pub mod config;
pub mod csr;
pub mod db;
pub mod forceatlas2;
pub mod leiden;
pub mod metrics;

use std::collections::HashMap;
use std::time::Instant;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tracing::info;

use crate::config::{
    CliConfig, DEFAULT_FA2_GRAVITY, DEFAULT_FA2_ITERATIONS, DEFAULT_FA2_JITTER_TOLERANCE,
    DEFAULT_FA2_SCALING_RATIO, DEFAULT_FA2_THETA, DEFAULT_LEIDEN_RESOLUTION,
    DEFAULT_PAGERANK_ALPHA, DEFAULT_PAGERANK_MAX_ITER, DEFAULT_PAGERANK_TOL, DEFAULT_SEED,
};
use crate::csr::DirectedGraph;
use crate::forceatlas2::{ForceAtlas2Config, forceatlas2_barnes_hut};
use crate::leiden::leiden_modularity;
use crate::metrics::{
    directed_domain_homophily, directed_pagerank, exact_average_clustering, giant_component,
};

/// Parameters controlling graph computation (matches Phase 3A Candidate B defaults).
#[derive(Debug, Clone, Copy, Serialize)]
pub struct EngineParams {
    pub seed: u64,
    pub resolution: f64,
    pub pagerank_alpha: f64,
    pub pagerank_max_iter: usize,
    pub pagerank_tol: f64,
    pub fa2_iterations: usize,
    pub fa2_theta: f64,
    pub fa2_scaling_ratio: f64,
    pub fa2_gravity: f64,
    pub fa2_jitter_tolerance: f64,
}

impl Default for EngineParams {
    fn default() -> Self {
        Self {
            seed: DEFAULT_SEED,
            resolution: DEFAULT_LEIDEN_RESOLUTION,
            pagerank_alpha: DEFAULT_PAGERANK_ALPHA,
            pagerank_max_iter: DEFAULT_PAGERANK_MAX_ITER,
            pagerank_tol: DEFAULT_PAGERANK_TOL,
            fa2_iterations: DEFAULT_FA2_ITERATIONS,
            fa2_theta: DEFAULT_FA2_THETA,
            fa2_scaling_ratio: DEFAULT_FA2_SCALING_RATIO,
            fa2_gravity: DEFAULT_FA2_GRAVITY,
            fa2_jitter_tolerance: DEFAULT_FA2_JITTER_TOLERANCE,
        }
    }
}

impl From<&CliConfig> for EngineParams {
    fn from(cfg: &CliConfig) -> Self {
        Self {
            seed: cfg.seed,
            resolution: cfg.resolution,
            pagerank_alpha: cfg.pagerank_alpha,
            pagerank_max_iter: DEFAULT_PAGERANK_MAX_ITER,
            pagerank_tol: DEFAULT_PAGERANK_TOL,
            fa2_iterations: cfg.fa2_iterations,
            fa2_theta: cfg.fa2_theta,
            fa2_scaling_ratio: cfg.fa2_scaling_ratio,
            fa2_gravity: cfg.fa2_gravity,
            fa2_jitter_tolerance: cfg.fa2_jitter_tolerance,
        }
    }
}

/// Matches `CommunityStat` in `backend/app/schemas/api.py` and `graph_summaries.community_distribution`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CommunityStat {
    pub community_id: i32,
    pub size: i32,
    pub percentage: f64,
    pub top_domain: String,
    pub top_paper_title: Option<String>,
}

/// Matches one row in PostgreSQL `paper_graph_layout`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LayoutRow {
    pub paper_id: String,
    pub x: f64,
    pub y: f64,
    pub community_id: i32,
    pub in_degree: i32,
    pub out_degree: i32,
    pub pagerank: f64,
    pub in_giant_component: bool,
}

/// Matches PostgreSQL `graph_summaries` (`id = "global"`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GraphSummaryRow {
    pub id: String,
    pub node_count: i32,
    pub edge_count: i32,
    pub modularity: f64,
    pub avg_degree: f64,
    pub avg_clustering: f64,
    pub homophily: f64,
    pub giant_component_size: i32,
    pub community_distribution: Vec<CommunityStat>,
}

/// Complete in-memory computation result ready for transactional PostgreSQL persistence.
#[derive(Debug, Clone)]
pub struct GraphAnalyticsOutput {
    pub layouts: Vec<LayoutRow>,
    pub summary: GraphSummaryRow,
    pub communities_count: usize,
    pub output_hash: String,
    pub compute_sec: f64,
    pub comm_sec: f64,
    pub metrics_sec: f64,
    pub layout_sec: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct RunReport {
    pub node_count: i32,
    pub edge_count: i32,
    pub modularity: f64,
    pub avg_degree: f64,
    pub avg_clustering: f64,
    pub homophily: f64,
    pub giant_component_size: i32,
    pub communities_count: usize,
    pub output_hash: String,
    pub load_sec: f64,
    pub compute_sec: f64,
    pub comm_sec: f64,
    pub metrics_sec: f64,
    pub layout_sec: f64,
    pub write_sec: f64,
    pub wrote_rows: usize,
}

#[inline]
fn round_decimals(val: f64, factor: f64) -> f64 {
    (val * factor).round() / factor
}

/// Compute a 16-hex-char SHA-256 fingerprint over `(paper_id, community_id, x, y, pagerank)`
/// identical to Phase 3A's `compute_output_hash`.
pub fn compute_output_hash(
    ids: &[String],
    partition: &[usize],
    xs: &[f64],
    ys: &[f64],
    pagerank: &[f64],
) -> String {
    let mut hasher = Sha256::new();
    for i in 0..ids.len() {
        let line = format!(
            "{}:{}:{:.3}:{:.3}:{:.6}\n",
            ids[i], partition[i], xs[i], ys[i], pagerank[i]
        );
        hasher.update(line.as_bytes());
    }
    let digest = hasher.finalize();
    digest.iter().take(8).map(|b| format!("{b:02x}")).collect()
}

/// Pure in-memory graph analytics computation (Leiden, giant component, PageRank, exact clustering,
/// homophily, top-15 community stats, and parallel Barnes-Hut ForceAtlas2 layout).
pub fn compute_graph_analytics(dir: &DirectedGraph, params: EngineParams) -> GraphAnalyticsOutput {
    let t0 = Instant::now();
    let n = dir.n;
    let m = dir.m;

    if n == 0 {
        return GraphAnalyticsOutput {
            layouts: Vec::new(),
            summary: GraphSummaryRow {
                id: "global".to_string(),
                node_count: 0,
                edge_count: 0,
                modularity: 0.0,
                avg_degree: 0.0,
                avg_clustering: 0.0,
                homophily: 0.0,
                giant_component_size: 0,
                community_distribution: Vec::new(),
            },
            communities_count: 0,
            output_hash: compute_output_hash(&[], &[], &[], &[], &[]),
            compute_sec: 0.0,
            comm_sec: 0.0,
            metrics_sec: 0.0,
            layout_sec: 0.0,
        };
    }

    let undir = dir.to_undirected_csr();

    // 1. Multi-Level Leiden community detection (modularity objective, deterministic seed)
    let t_comm = Instant::now();
    let (partition, raw_modularity) = leiden_modularity(&undir, params.resolution, params.seed);
    let comm_sec = t_comm.elapsed().as_secs_f64();
    let communities_count = partition.iter().copied().max().map_or(0, |c| c + 1);

    // 2. Metrics: giant component, directed PageRank, exact clustering, avg_degree, domain homophily
    let t_met = Instant::now();
    let (in_giant, giant_size) = giant_component(&undir);
    let pagerank = directed_pagerank(
        dir,
        params.pagerank_alpha,
        params.pagerank_max_iter,
        params.pagerank_tol,
    );
    let raw_clustering = exact_average_clustering(&undir);
    let raw_avg_degree = (2.0 * (undir.unique_edges as f64)) / (n as f64);
    let raw_homophily = directed_domain_homophily(dir);
    let metrics_sec = t_met.elapsed().as_secs_f64();

    // 3. True Parallel Barnes-Hut ForceAtlas2 layout normalized into [-1000, 1000]
    let t_lay = Instant::now();
    let fa2_cfg = ForceAtlas2Config {
        iterations: params.fa2_iterations,
        barnes_hut_theta: params.fa2_theta,
        scaling_ratio: params.fa2_scaling_ratio,
        gravity: params.fa2_gravity,
        jitter_tolerance: params.fa2_jitter_tolerance,
        seed: params.seed,
    };
    let (xs, ys) = forceatlas2_barnes_hut(&undir, fa2_cfg);
    let layout_sec = t_lay.elapsed().as_secs_f64();

    let output_hash = compute_output_hash(&dir.ids, &partition, &xs, &ys, &pagerank);

    // Build layout rows matching backend/ml/graph_analytics.py rounding (x, y rounded to 3 decimals)
    let mut layouts = Vec::with_capacity(n);
    for i in 0..n {
        layouts.push(LayoutRow {
            paper_id: dir.ids[i].clone(),
            x: round_decimals(xs[i], 1000.0),
            y: round_decimals(ys[i], 1000.0),
            community_id: partition[i] as i32,
            in_degree: dir.in_degree(i),
            out_degree: dir.out_degree(i),
            pagerank: pagerank[i],
            in_giant_component: in_giant[i],
        });
    }

    // Build top-15 community distribution matching `CommunityStat`
    let mut comm_members: Vec<Vec<usize>> = vec![Vec::new(); communities_count];
    for (u, &cid) in partition.iter().enumerate() {
        comm_members[cid].push(u);
    }

    let mut community_distribution = Vec::with_capacity(communities_count.min(15));
    for (cid, members) in comm_members.iter().enumerate().take(15) {
        if members.is_empty() {
            continue;
        }
        let mut domain_counts: HashMap<&str, usize> = HashMap::new();
        for &u in members {
            *domain_counts.entry(dir.domains[u].as_str()).or_insert(0) += 1;
        }
        let top_domain = domain_counts
            .into_iter()
            .max_by(|(d1, c1), (d2, c2)| c1.cmp(c2).then_with(|| d2.cmp(d1)))
            .map(|(d, _)| d.to_string())
            .unwrap_or_default();

        // Top paper maximizes (in_degree, citations_count), breaking ties by smallest paper_id
        let top_paper_idx = members
            .iter()
            .copied()
            .max_by(|&a, &b| {
                dir.in_degree(a)
                    .cmp(&dir.in_degree(b))
                    .then_with(|| dir.citations[a].cmp(&dir.citations[b]))
                    .then_with(|| dir.ids[b].cmp(&dir.ids[a]))
            });

        let pct = round_decimals((members.len() as f64 / n as f64) * 100.0, 100.0);
        community_distribution.push(CommunityStat {
            community_id: cid as i32,
            size: members.len() as i32,
            percentage: pct,
            top_domain,
            top_paper_title: top_paper_idx.map(|idx| dir.titles[idx].clone()),
        });
    }

    let summary = GraphSummaryRow {
        id: "global".to_string(),
        node_count: n as i32,
        edge_count: m as i32,
        modularity: round_decimals(raw_modularity, 10_000.0),
        avg_degree: round_decimals(raw_avg_degree, 1_000.0),
        avg_clustering: round_decimals(raw_clustering, 10_000.0),
        homophily: round_decimals(raw_homophily, 10_000.0),
        giant_component_size: giant_size as i32,
        community_distribution,
    };

    let compute_sec = t0.elapsed().as_secs_f64();
    GraphAnalyticsOutput {
        layouts,
        summary,
        communities_count,
        output_hash,
        compute_sec,
        comm_sec,
        metrics_sec,
        layout_sec,
    }
}

/// End-to-end PostgreSQL execution: load corpus -> compute Leiden + metrics + FA2 -> transactional write.
pub async fn run_graph_engine(cfg: &CliConfig) -> Result<RunReport, String> {
    let db_url = cfg.normalized_database_url();
    let mut client = db::connect_postgres(&db_url).await?;

    let t_load = Instant::now();
    let graph = db::load_graph_from_db(&client).await?;
    let load_sec = t_load.elapsed().as_secs_f64();

    if graph.n == 0 {
        info!("No papers found in database; skipping graph analytics with 0 writes.");
        return Ok(RunReport {
            node_count: 0,
            edge_count: 0,
            modularity: 0.0,
            avg_degree: 0.0,
            avg_clustering: 0.0,
            homophily: 0.0,
            giant_component_size: 0,
            communities_count: 0,
            output_hash: compute_output_hash(&[], &[], &[], &[], &[]),
            load_sec: round_decimals(load_sec, 10_000.0),
            compute_sec: 0.0,
            comm_sec: 0.0,
            metrics_sec: 0.0,
            layout_sec: 0.0,
            write_sec: 0.0,
            wrote_rows: 0,
        });
    }

    let params = EngineParams::from(cfg);
    info!(
        "Computing graph analytics on {} nodes and {} directed edges (seed={})...",
        graph.n, graph.m, params.seed
    );
    let output = compute_graph_analytics(&graph, params);

    let t_write = Instant::now();
    let computed_at = Utc::now();
    db::write_analytics_to_db(&mut client, &output, computed_at).await?;
    let write_sec = t_write.elapsed().as_secs_f64();

    Ok(RunReport {
        node_count: output.summary.node_count,
        edge_count: output.summary.edge_count,
        modularity: output.summary.modularity,
        avg_degree: output.summary.avg_degree,
        avg_clustering: output.summary.avg_clustering,
        homophily: output.summary.homophily,
        giant_component_size: output.summary.giant_component_size,
        communities_count: output.communities_count,
        output_hash: output.output_hash,
        load_sec: round_decimals(load_sec, 10_000.0),
        compute_sec: round_decimals(output.compute_sec, 10_000.0),
        comm_sec: round_decimals(output.comm_sec, 10_000.0),
        metrics_sec: round_decimals(output.metrics_sec, 10_000.0),
        layout_sec: round_decimals(output.layout_sec, 10_000.0),
        write_sec: round_decimals(write_sec, 10_000.0),
        wrote_rows: output.layouts.len(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::csr::PaperNode;

    fn make_graph(n: usize, edges: &[(usize, usize)], domains: &[&str]) -> DirectedGraph {
        let papers: Vec<PaperNode> = (0..n)
            .map(|i| PaperNode {
                id: format!("P{i:03}"),
                title: format!("Paper {i}"),
                primary_domain: domains.get(i).copied().unwrap_or("Machine Learning").to_string(),
                citations_count: (10 + i as i32) * 5,
            })
            .collect();
        let raw_edges: Vec<(String, String)> = edges
            .iter()
            .map(|&(u, v)| (format!("P{u:03}"), format!("P{v:03}")))
            .collect();
        DirectedGraph::from_papers_and_edges(papers, &raw_edges)
    }

    /// 1. Two triangles joined by one bridge edge (exact Q = 5/14, 2 communities, exact clustering = 7/9).
    #[test]
    fn unit_two_triangles_with_bridge() {
        let edges = [(0, 1), (1, 2), (2, 0), (3, 4), (4, 5), (5, 3), (2, 3)];
        let domains = ["ML", "ML", "ML", "QC", "QC", "QC"];
        let g = make_graph(6, &edges, &domains);
        let res = compute_graph_analytics(&g, EngineParams::default());

        assert_eq!(res.summary.node_count, 6);
        assert_eq!(res.summary.edge_count, 7);
        assert_eq!(res.communities_count, 2);
        assert_eq!(res.summary.giant_component_size, 6);
        assert!((res.summary.modularity - (5.0 / 14.0)).abs() < 1e-3);
        // 6 intra-domain edges out of 7 directed edges
        assert!((res.summary.homophily - (6.0 / 7.0)).abs() < 1e-3);
        // 4 nodes deg=2 (c=1.0), 2 bridge nodes deg=3 (c=1/3) -> avg = 7/9 = 0.7778
        assert!((res.summary.avg_clustering - (7.0 / 9.0)).abs() < 1e-3);

        // Verify each triangle stays together in its own community
        assert_eq!(res.layouts[0].community_id, res.layouts[1].community_id);
        assert_eq!(res.layouts[1].community_id, res.layouts[2].community_id);
        assert_eq!(res.layouts[3].community_id, res.layouts[4].community_id);
        assert_eq!(res.layouts[4].community_id, res.layouts[5].community_id);
        assert_ne!(res.layouts[0].community_id, res.layouts[3].community_id);

        for lay in &res.layouts {
            assert!(lay.x.is_finite() && lay.y.is_finite());
            assert!((-1000.0..=1000.0).contains(&lay.x));
            assert!((-1000.0..=1000.0).contains(&lay.y));
        }
    }

    /// 2. Classic Zachary's Karate Club graph (34 nodes, 78 edges).
    #[test]
    fn unit_karate_club_graph() {
        let edges = [
            (0, 1), (0, 2), (0, 3), (0, 4), (0, 5), (0, 6), (0, 7), (0, 8), (0, 10), (0, 11),
            (0, 12), (0, 13), (0, 17), (0, 19), (0, 21), (0, 31),
            (1, 2), (1, 3), (1, 7), (1, 13), (1, 17), (1, 19), (1, 21), (1, 30),
            (2, 3), (2, 7), (2, 8), (2, 9), (2, 13), (2, 27), (2, 28), (2, 32),
            (3, 7), (3, 12), (3, 13),
            (4, 6), (4, 10),
            (5, 6), (5, 10), (5, 16),
            (6, 16),
            (8, 30), (8, 32), (8, 33),
            (9, 33),
            (13, 33),
            (14, 32), (14, 33),
            (15, 32), (15, 33),
            (18, 32), (18, 33),
            (19, 33),
            (20, 32), (20, 33),
            (22, 32), (22, 33),
            (23, 25), (23, 27), (23, 29), (23, 32), (23, 33),
            (24, 25), (24, 27), (24, 31),
            (25, 31),
            (26, 29), (26, 33),
            (27, 33),
            (28, 31), (28, 33),
            (29, 32), (29, 33),
            (30, 32), (30, 33),
            (31, 32), (31, 33),
            (32, 33),
        ];
        assert_eq!(edges.len(), 78);
        let domains = vec!["Social"; 34];
        let g = make_graph(34, &edges, &domains);
        let res = compute_graph_analytics(&g, EngineParams::default());

        assert_eq!(res.summary.node_count, 34);
        assert_eq!(res.summary.edge_count, 78);
        assert_eq!(res.summary.giant_component_size, 34);
        // Classic Karate Club optimal modularity is ~0.4198 (4 communities); Mr. Hi (0) != Officer (33)
        assert!(
            res.summary.modularity >= 0.41,
            "expected Karate Club Q >= 0.41, got {}",
            res.summary.modularity
        );
        assert!((2..=5).contains(&res.communities_count));
        assert_ne!(res.layouts[0].community_id, res.layouts[33].community_id);
        // Exact nx.average_clustering(nx.karate_club_graph()) == 0.5706384782076823
        assert!((res.summary.avg_clustering - 0.5706).abs() < 1e-3);
    }

    /// 3. Empty graph (0 nodes, 0 edges).
    #[test]
    fn unit_empty_graph() {
        let g = make_graph(0, &[], &[]);
        let res = compute_graph_analytics(&g, EngineParams::default());
        assert_eq!(res.summary.node_count, 0);
        assert_eq!(res.summary.edge_count, 0);
        assert_eq!(res.summary.giant_component_size, 0);
        assert_eq!(res.communities_count, 0);
        assert!(res.layouts.is_empty());
        assert!(res.summary.community_distribution.is_empty());
    }

    /// 4. Single isolated node (1 node, 0 edges).
    #[test]
    fn unit_single_node_graph() {
        let g = make_graph(1, &[], &["Quantum Computing"]);
        let res = compute_graph_analytics(&g, EngineParams::default());
        assert_eq!(res.summary.node_count, 1);
        assert_eq!(res.summary.edge_count, 0);
        assert_eq!(res.summary.giant_component_size, 1);
        assert_eq!(res.communities_count, 1);
        assert_eq!(res.summary.modularity, 0.0);
        assert_eq!(res.layouts.len(), 1);
        assert_eq!(res.layouts[0].x, 0.0);
        assert_eq!(res.layouts[0].y, 0.0);
        assert!(res.layouts[0].in_giant_component);
    }

    /// 5. Fully disconnected nodes (5 nodes, 0 edges).
    #[test]
    fn unit_disconnected_nodes_graph() {
        let domains = ["ML", "ML", "NLP", "CV", "Bio"];
        let g = make_graph(5, &[], &domains);
        let res = compute_graph_analytics(&g, EngineParams::default());
        assert_eq!(res.summary.node_count, 5);
        assert_eq!(res.summary.edge_count, 0);
        assert_eq!(res.summary.giant_component_size, 1);
        assert_eq!(res.communities_count, 5);
        assert_eq!(res.summary.modularity, 0.0);
        assert_eq!(res.summary.avg_clustering, 0.0);
        assert_eq!(res.layouts.len(), 5);
        for lay in &res.layouts {
            assert!(lay.x.is_finite() && lay.y.is_finite());
            assert!((-1000.0..=1000.0).contains(&lay.x));
            assert!((-1000.0..=1000.0).contains(&lay.y));
        }
    }

    /// 6. Strict determinism across two independent runs with seed = 42.
    #[test]
    fn unit_strict_determinism_seed_42() {
        let edges = [
            (0, 1), (0, 2), (0, 3), (1, 2), (1, 3), (2, 3),
            (4, 5), (4, 6), (4, 7), (5, 6), (5, 7), (6, 7),
            (8, 9), (8, 10), (9, 10),
            (3, 4), (7, 8),
        ];
        let domains = ["ML", "ML", "ML", "ML", "NLP", "NLP", "NLP", "NLP", "CV", "CV", "CV"];
        let g = make_graph(11, &edges, &domains);

        let r1 = compute_graph_analytics(&g, EngineParams::default());
        let r2 = compute_graph_analytics(&g, EngineParams::default());

        assert_eq!(r1.output_hash, r2.output_hash);
        assert_eq!(r1.summary, r2.summary);
        assert_eq!(r1.layouts, r2.layouts);
    }
}
