use std::path::PathBuf;
use std::time::Instant;

use graph_race::csr::DirectedGraph;
use graph_race::run_candidate_b_rust_native;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let mut engine = String::from("rust-native");
    let mut input_dir: Option<PathBuf> = None;
    let mut seed: u64 = 42;

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--engine" => {
                i += 1;
                engine = args.get(i).cloned().unwrap_or_default();
            }
            "--input" => {
                i += 1;
                input_dir = args.get(i).map(PathBuf::from);
            }
            "--seed" => {
                i += 1;
                seed = args
                    .get(i)
                    .and_then(|s| s.parse().ok())
                    .unwrap_or(42);
            }
            other => {
                eprintln!("Unknown argument: {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }

    let dir_path = input_dir.unwrap_or_else(|| {
        eprintln!("Usage: graph-race --engine rust-native|rust-igraph --input <dir> [--seed 42]");
        std::process::exit(2);
    });

    let t_load = Instant::now();
    let dir = DirectedGraph::from_tsv_dir(&dir_path).unwrap_or_else(|e| {
        eprintln!("Failed to load dataset: {e}");
        std::process::exit(1);
    });
    let load_sec = t_load.elapsed().as_secs_f64();

    let output = match engine.as_str() {
        "rust-native" => run_candidate_b_rust_native(&dir, seed, load_sec),
        #[cfg(feature = "igraph")]
        "rust-igraph" => graph_race::igraph_ffi::run_candidate_c_igraph(&dir, seed, load_sec)
            .unwrap_or_else(|e| {
                eprintln!("Candidate C failed: {e}");
                std::process::exit(1);
            }),
        other => {
            eprintln!("Unsupported engine '{other}'. Expected 'rust-native' or 'rust-igraph'.");
            std::process::exit(2);
        }
    };

    println!(
        "{}",
        serde_json::to_string_pretty(&output).expect("serialize race output")
    );
}
