use std::path::PathBuf;

use serde::Deserialize;

use graph_engine::config::{
    CliConfig, DEFAULT_FA2_GRAVITY, DEFAULT_FA2_ITERATIONS, DEFAULT_FA2_JITTER_TOLERANCE,
    DEFAULT_FA2_SCALING_RATIO, DEFAULT_FA2_THETA, DEFAULT_LEIDEN_RESOLUTION,
    DEFAULT_PAGERANK_ALPHA, DEFAULT_SEED,
};
use graph_engine::db::{connect_postgres, read_back_persisted_state};
use graph_engine::run_graph_engine;

#[derive(Debug, Deserialize)]
struct BaselineContract {
    graph: BaselineGraph,
    gates: BaselineGates,
}

#[derive(Debug, Deserialize)]
struct BaselineGraph {
    node_count: i32,
    edge_count: i32,
    homophily: f64,
    giant_component_size: i32,
    avg_degree: f64,
    avg_clustering: f64,
}

#[derive(Debug, Deserialize)]
struct BaselineGates {
    modularity_min: f64,
    homophily_tolerance: f64,
    coord_bounds: [f64; 2],
}

fn make_cli_config(database_url: String) -> CliConfig {
    CliConfig {
        database_url,
        seed: DEFAULT_SEED,
        resolution: DEFAULT_LEIDEN_RESOLUTION,
        pagerank_alpha: DEFAULT_PAGERANK_ALPHA,
        fa2_iterations: DEFAULT_FA2_ITERATIONS,
        fa2_theta: DEFAULT_FA2_THETA,
        fa2_scaling_ratio: DEFAULT_FA2_SCALING_RATIO,
        fa2_gravity: DEFAULT_FA2_GRAVITY,
        fa2_jitter_tolerance: DEFAULT_FA2_JITTER_TOLERANCE,
    }
}

/// Gate 2 + Gate 3 integration test against an isolated COPY database (`RUST_GATE_DATABASE_URL`).
///
/// Safety guard: refuses to run if the target database is named `discoverscholars` or
/// `discoverscholars_test`, so it can never touch the dev DB or Python test DB.
#[tokio::test]
async fn postgres_copy_db_parity_and_determinism_gate() {
    let Ok(gate_url) = std::env::var("RUST_GATE_DATABASE_URL") else {
        eprintln!(
            "Skipping Postgres copy-DB parity test: set RUST_GATE_DATABASE_URL to an isolated copy DB."
        );
        return;
    };

    // Hard safety guard: never write to dev DB or Python test DB
    let db_name = gate_url
        .split('?')
        .next()
        .unwrap_or("")
        .rsplit('/')
        .next()
        .unwrap_or("");
    assert!(
        db_name != "discoverscholars" && db_name != "discoverscholars_test",
        "Refusing to run integration write gate against protected DB '{db_name}'"
    );

    let baseline_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../contracts/graph.baseline.json");
    let baseline: BaselineContract = serde_json::from_str(
        &std::fs::read_to_string(&baseline_path).expect("read contracts/graph.baseline.json"),
    )
    .expect("parse contracts/graph.baseline.json");

    let cfg = make_cli_config(gate_url);
    let norm_url = cfg.normalized_database_url();

    // Run #1
    let report1 = run_graph_engine(&cfg).await.expect("graph-engine run 1");
    let client = connect_postgres(&norm_url).await.expect("connect run 1");
    let (sum1_opt, lay1) = read_back_persisted_state(&client)
        .await
        .expect("read back run 1");
    let (sum1, sum1_ts) = sum1_opt.expect("graph_summaries row present after run 1");

    // Verify single computed_at across graph_summaries and all paper_graph_layout rows
    assert_eq!(lay1.len(), baseline.graph.node_count as usize);
    for (row, ts) in &lay1 {
        assert_eq!(*ts, sum1_ts, "mismatched computed_at on {}", row.paper_id);
        assert!(row.x.is_finite() && row.y.is_finite());
        assert!(row.x >= baseline.gates.coord_bounds[0] && row.x <= baseline.gates.coord_bounds[1]);
        assert!(row.y >= baseline.gates.coord_bounds[0] && row.y <= baseline.gates.coord_bounds[1]);
    }

    // Run #2 (idempotency & strict determinism check)
    let report2 = run_graph_engine(&cfg).await.expect("graph-engine run 2");
    let (sum2_opt, lay2) = read_back_persisted_state(&client)
        .await
        .expect("read back run 2");
    let (sum2, sum2_ts) = sum2_opt.expect("graph_summaries row present after run 2");
    assert!(sum2_ts >= sum1_ts);

    // Identical graph_summaries row and every paper_graph_layout row across two runs
    assert_eq!(sum1, sum2, "graph_summaries differed between run 1 and run 2");
    assert_eq!(report1.output_hash, report2.output_hash);
    assert_eq!(report1.output_hash, "a11c474a022b16ae");
    assert_eq!(lay1.len(), lay2.len());
    for ((r1, _), (r2, _)) in lay1.iter().zip(lay2.iter()) {
        assert_eq!(r1, r2, "paper_graph_layout differed for {}", r1.paper_id);
    }

    // Gate 3: Parity vs contracts/graph.baseline.json
    assert_eq!(sum1.id, "global");
    assert_eq!(sum1.node_count, baseline.graph.node_count);
    assert_eq!(sum1.edge_count, baseline.graph.edge_count);
    assert!(
        sum1.modularity >= baseline.gates.modularity_min,
        "modularity {} below gate {}",
        sum1.modularity,
        baseline.gates.modularity_min
    );
    assert!(
        (sum1.homophily - baseline.graph.homophily).abs() <= baseline.gates.homophily_tolerance,
        "homophily {} outside ±{} of {}",
        sum1.homophily,
        baseline.gates.homophily_tolerance,
        baseline.graph.homophily
    );
    assert_eq!(sum1.giant_component_size, baseline.graph.giant_component_size);
    assert_eq!(sum1.avg_degree, baseline.graph.avg_degree);
    assert_eq!(sum1.avg_clustering, baseline.graph.avg_clustering);
    assert_eq!(sum1.community_distribution.len(), 15);
    for (idx, c) in sum1.community_distribution.iter().enumerate() {
        assert_eq!(c.community_id, idx as i32);
        assert!(c.size > 0);
        assert!(!c.top_domain.is_empty());
        assert!(c.top_paper_title.is_some());
    }
}
