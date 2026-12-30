use clap::Parser;

/// Production default parameters (identical to Phase 3A real_corpus winner `a11c474a022b16ae`).
pub const DEFAULT_SEED: u64 = 42;
pub const DEFAULT_LEIDEN_RESOLUTION: f64 = 1.0;
pub const DEFAULT_PAGERANK_ALPHA: f64 = 0.85;
pub const DEFAULT_PAGERANK_MAX_ITER: usize = 50;
pub const DEFAULT_PAGERANK_TOL: f64 = 1e-6;
pub const DEFAULT_FA2_ITERATIONS: usize = 100;
pub const DEFAULT_FA2_THETA: f64 = 1.2;
pub const DEFAULT_FA2_SCALING_RATIO: f64 = 2.0;
pub const DEFAULT_FA2_GRAVITY: f64 = 1.0;
pub const DEFAULT_FA2_JITTER_TOLERANCE: f64 = 1.0;
pub const DB_INSERT_BATCH_SIZE: usize = 1000;

/// DiscoverScholars v2 Rust Graph Analytics CLI.
#[derive(Debug, Clone, Parser)]
#[command(
    name = "graph-engine",
    version,
    about = "Compute Leiden communities, PageRank, giant component, clustering, homophily, and Barnes-Hut ForceAtlas2 layout in PostgreSQL."
)]
pub struct CliConfig {
    /// PostgreSQL connection string (accepts both postgresql:// and SQLAlchemy's postgresql+psycopg://).
    #[arg(long = "database-url", env = "DATABASE_URL")]
    pub database_url: String,

    /// Deterministic PRNG seed for Leiden and ForceAtlas2.
    #[arg(long, default_value_t = DEFAULT_SEED)]
    pub seed: u64,

    /// Leiden modularity resolution parameter.
    #[arg(long, default_value_t = DEFAULT_LEIDEN_RESOLUTION)]
    pub resolution: f64,

    /// Directed PageRank damping factor (alpha).
    #[arg(long, default_value_t = DEFAULT_PAGERANK_ALPHA)]
    pub pagerank_alpha: f64,

    /// ForceAtlas2 iterations.
    #[arg(long, default_value_t = DEFAULT_FA2_ITERATIONS)]
    pub fa2_iterations: usize,

    /// ForceAtlas2 Barnes-Hut theta approximation threshold.
    #[arg(long, default_value_t = DEFAULT_FA2_THETA)]
    pub fa2_theta: f64,

    /// ForceAtlas2 repulsion scaling ratio.
    #[arg(long, default_value_t = DEFAULT_FA2_SCALING_RATIO)]
    pub fa2_scaling_ratio: f64,

    /// ForceAtlas2 central gravity coefficient.
    #[arg(long, default_value_t = DEFAULT_FA2_GRAVITY)]
    pub fa2_gravity: f64,

    /// ForceAtlas2 jitter tolerance.
    #[arg(long, default_value_t = DEFAULT_FA2_JITTER_TOLERANCE)]
    pub fa2_jitter_tolerance: f64,
}

impl CliConfig {
    /// Return a `tokio-postgres`-compatible connection URL by stripping SQLAlchemy's `+psycopg` driver prefix.
    pub fn normalized_database_url(&self) -> String {
        normalize_database_url(&self.database_url)
    }
}

/// Normalize SQLAlchemy-style PostgreSQL URLs (`postgresql+psycopg://...`) to standard `postgresql://...`.
pub fn normalize_database_url(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix("postgresql+psycopg://") {
        format!("postgresql://{rest}")
    } else if let Some(rest) = trimmed.strip_prefix("postgresql+psycopg2://") {
        format!("postgresql://{rest}")
    } else {
        trimmed.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_sqlalchemy_psycopg_url_prefix() {
        assert_eq!(
            normalize_database_url("postgresql+psycopg://localhost:5432/discoverscholars"),
            "postgresql://localhost:5432/discoverscholars"
        );
        assert_eq!(
            normalize_database_url("postgresql+psycopg://u:p@db:5432/mydb?sslmode=require"),
            "postgresql://u:p@db:5432/mydb?sslmode=require"
        );
        assert_eq!(
            normalize_database_url("postgresql://localhost:5432/discoverscholars"),
            "postgresql://localhost:5432/discoverscholars"
        );
        assert_eq!(
            normalize_database_url("postgres://localhost:5432/discoverscholars"),
            "postgres://localhost:5432/discoverscholars"
        );
    }
}
