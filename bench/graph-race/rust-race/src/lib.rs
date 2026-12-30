pub mod csr;
pub mod forceatlas2;
pub mod igraph_ffi;
pub mod leiden;
pub mod metrics;

use std::time::Instant;

use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::csr::DirectedGraph;
use crate::forceatlas2::{ForceAtlas2Config, forceatlas2_barnes_hut};
use crate::leiden::leiden_modularity;
use crate::metrics::{
    directed_homophily, directed_pagerank, exact_average_clustering, giant_component,
    normalized_mutual_information,
};

#[derive(Debug, Clone, Serialize)]
pub struct RaceOutput {
    pub engine: String,
    pub dataset: String,
    pub seed: u64,
    pub node_count: usize,
    pub edge_count: usize,
    pub modularity: f64,
    pub homophily: f64,
    pub nmi: Option<f64>,
    pub communities_count: usize,
    pub giant_component_size: usize,
    pub avg_degree: f64,
    pub avg_clustering: f64,
    pub clustering_skipped: bool,
    pub coord_min: f64,
    pub coord_max: f64,
    pub load_sec: f64,
    pub comm_sec: f64,
    pub metrics_sec: f64,
    pub layout_sec: f64,
    pub total_compute_sec: f64,
    pub output_hash: String,
}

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

pub fn run_candidate_b_rust_native(dir: &DirectedGraph, seed: u64, load_sec: f64) -> RaceOutput {
    let t0 = Instant::now();
    let undir = dir.to_undirected_csr();

    let t_comm0 = Instant::now();
    let (partition, modularity) = leiden_modularity(&undir, 1.0, seed);
    let comm_sec = t_comm0.elapsed().as_secs_f64();

    let communities_count = partition.iter().copied().max().map_or(0, |m| m + 1);

    let t_met0 = Instant::now();
    let (_in_giant, giant_size) = giant_component(&undir);
    let pagerank = directed_pagerank(dir, 0.85, 50, 1e-6);
    let avg_clustering = exact_average_clustering(&undir);
    let avg_degree = if dir.n > 0 {
        (2.0 * (undir.unique_edges as f64)) / (dir.n as f64)
    } else {
        0.0
    };
    let homophily = directed_homophily(dir);
    let metrics_sec = t_met0.elapsed().as_secs_f64();

    let t_lay0 = Instant::now();
    let fa2_cfg = ForceAtlas2Config {
        iterations: 100,
        barnes_hut_theta: 1.2,
        scaling_ratio: 2.0,
        gravity: 1.0,
        jitter_tolerance: 1.0,
        seed,
    };
    let (xs, ys) = forceatlas2_barnes_hut(&undir, fa2_cfg);
    let layout_sec = t_lay0.elapsed().as_secs_f64();

    let total_compute_sec = t0.elapsed().as_secs_f64();

    let nmi = if dir.has_ground_truth {
        Some((normalized_mutual_information(&dir.labels, &partition) * 10000.0).round() / 10000.0)
    } else {
        None
    };

    let coord_min = xs
        .iter()
        .chain(ys.iter())
        .copied()
        .fold(f64::INFINITY, f64::min);
    let coord_max = xs
        .iter()
        .chain(ys.iter())
        .copied()
        .fold(f64::NEG_INFINITY, f64::max);

    let output_hash = compute_output_hash(&dir.ids, &partition, &xs, &ys, &pagerank);

    RaceOutput {
        engine: "candidate_b_rust_native_leiden_fa2".to_string(),
        dataset: dir.name.clone(),
        seed,
        node_count: dir.n,
        edge_count: dir.m,
        modularity: (modularity * 10000.0).round() / 10000.0,
        homophily: (homophily * 10000.0).round() / 10000.0,
        nmi,
        communities_count,
        giant_component_size: giant_size,
        avg_degree: (avg_degree * 1000.0).round() / 1000.0,
        avg_clustering: (avg_clustering * 10000.0).round() / 10000.0,
        clustering_skipped: false,
        coord_min: if dir.n > 0 {
            (coord_min * 1000.0).round() / 1000.0
        } else {
            0.0
        },
        coord_max: if dir.n > 0 {
            (coord_max * 1000.0).round() / 1000.0
        } else {
            0.0
        },
        load_sec: (load_sec * 10000.0).round() / 10000.0,
        comm_sec: (comm_sec * 10000.0).round() / 10000.0,
        metrics_sec: (metrics_sec * 10000.0).round() / 10000.0,
        layout_sec: (layout_sec * 10000.0).round() / 10000.0,
        total_compute_sec: (total_compute_sec * 10000.0).round() / 10000.0,
        output_hash,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_graph(n: usize, edges: &[(u32, u32)], labels: &[u32]) -> DirectedGraph {
        let ids: Vec<String> = (0..n).map(|i| format!("N{i}")).collect();
        let citations = vec![10; n];
        let src: Vec<u32> = edges.iter().map(|&(u, _)| u).collect();
        let dst: Vec<u32> = edges.iter().map(|&(_, v)| v).collect();
        DirectedGraph::from_parts(
            "test".to_string(),
            true,
            ids,
            labels.to_vec(),
            citations,
            src,
            dst,
        )
    }

    #[test]
    fn two_triangles_with_bridge_recovers_exact_communities_and_modularity() {
        // Triangle {0,1,2} + Triangle {3,4,5} + bridge (2,3)
        let edges = [(0, 1), (1, 2), (2, 0), (3, 4), (4, 5), (5, 3), (2, 3)];
        let labels = [0, 0, 0, 1, 1, 1];
        let g = make_graph(6, &edges, &labels);
        let res = run_candidate_b_rust_native(&g, 42, 0.0);

        assert_eq!(res.communities_count, 2);
        assert_eq!(res.giant_component_size, 6);
        assert!((res.modularity - (5.0 / 14.0)).abs() < 1e-3);
        assert_eq!(res.nmi, Some(1.0));
        // Exact local clustering: 4 nodes with deg=2 (c=1.0), 2 bridge nodes with deg=3 (c=1/3)
        let expected_clust = (4.0 * 1.0 + 2.0 * (1.0 / 3.0)) / 6.0;
        assert!((res.avg_clustering - expected_clust).abs() < 1e-3);
        assert!(res.coord_min >= -1000.001 && res.coord_max <= 1000.001);
    }

    #[test]
    fn empty_single_and_disconnected_graphs_are_safe() {
        let empty = make_graph(0, &[], &[]);
        let r0 = run_candidate_b_rust_native(&empty, 42, 0.0);
        assert_eq!(r0.node_count, 0);
        assert_eq!(r0.giant_component_size, 0);

        let single = make_graph(1, &[], &[0]);
        let r1 = run_candidate_b_rust_native(&single, 42, 0.0);
        assert_eq!(r1.node_count, 1);
        assert_eq!(r1.giant_component_size, 1);
        assert_eq!(r1.modularity, 0.0);

        let disc = make_graph(5, &[], &[0, 0, 1, 1, 2]);
        let r5 = run_candidate_b_rust_native(&disc, 42, 0.0);
        assert_eq!(r5.node_count, 5);
        assert_eq!(r5.giant_component_size, 1);
        assert_eq!(r5.communities_count, 5);
    }

    #[test]
    fn rust_native_is_strictly_deterministic_with_seed_42() {
        // Two 4-cliques joined by 1 bridge edge
        let edges = [
            (0, 1), (0, 2), (0, 3), (1, 2), (1, 3), (2, 3),
            (4, 5), (4, 6), (4, 7), (5, 6), (5, 7), (6, 7),
            (3, 4),
        ];
        let labels = [0, 0, 0, 0, 1, 1, 1, 1];
        let g = make_graph(8, &edges, &labels);
        let a = run_candidate_b_rust_native(&g, 42, 0.0);
        let b = run_candidate_b_rust_native(&g, 42, 0.0);
        assert_eq!(a.output_hash, b.output_hash);
        assert_eq!(a.modularity, b.modularity);
        assert_eq!(a.communities_count, b.communities_count);
    }

    #[cfg(feature = "igraph")]
    #[test]
    fn rust_igraph_matches_known_two_triangles_and_is_deterministic() {
        let edges = [(0, 1), (1, 2), (2, 0), (3, 4), (4, 5), (5, 3), (2, 3)];
        let labels = [0, 0, 0, 1, 1, 1];
        let g = make_graph(6, &edges, &labels);
        let a = crate::igraph_ffi::run_candidate_c_igraph(&g, 42, 0.0).expect("igraph run 1");
        let b = crate::igraph_ffi::run_candidate_c_igraph(&g, 42, 0.0).expect("igraph run 2");
        assert_eq!(a.communities_count, 2);
        assert_eq!(a.giant_component_size, 6);
        assert!((a.modularity - (5.0 / 14.0)).abs() < 1e-3);
        assert_eq!(a.nmi, Some(1.0));
        assert_eq!(a.output_hash, b.output_hash);
    }
}
