use clap::Parser;
use tracing_subscriber::EnvFilter;

use graph_engine::config::CliConfig;
use graph_engine::run_graph_engine;

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .with_writer(std::io::stderr)
        .init();

    let cfg = CliConfig::parse();
    match run_graph_engine(&cfg).await {
        Ok(report) => {
            println!(
                "{}",
                serde_json::to_string_pretty(&report).expect("serialize run report")
            );
        }
        Err(err) => {
            eprintln!("graph-engine error: {err}");
            std::process::exit(1);
        }
    }
}
