use chrono::{DateTime, Utc};
use tokio_postgres::{Client, NoTls};
use tracing::info;

use crate::config::DB_INSERT_BATCH_SIZE;
use crate::csr::{DirectedGraph, PaperNode};
use crate::{GraphAnalyticsOutput, GraphSummaryRow, LayoutRow};

/// Connect to PostgreSQL using a normalized `postgresql://` URL.
pub async fn connect_postgres(database_url: &str) -> Result<Client, String> {
    let (client, connection) = tokio_postgres::connect(database_url, NoTls)
        .await
        .map_err(|e| format!("failed to connect to PostgreSQL: {e}"))?;

    tokio::spawn(async move {
        if let Err(err) = connection.await {
            tracing::error!("PostgreSQL connection error: {err}");
        }
    });

    Ok(client)
}

/// Load papers (`ORDER BY id ASC`) and directed citation edges (`ORDER BY source_paper_id ASC, target_paper_id ASC`).
pub async fn load_graph_from_db(client: &Client) -> Result<DirectedGraph, String> {
    let paper_rows = client
        .query(
            "SELECT id, title, primary_domain, COALESCE(citations_count, 0) \
             FROM papers \
             ORDER BY id ASC",
            &[],
        )
        .await
        .map_err(|e| format!("failed to query papers: {e}"))?;

    if paper_rows.is_empty() {
        return Ok(DirectedGraph::from_papers_and_edges(Vec::new(), &[]));
    }

    let papers: Vec<PaperNode> = paper_rows
        .into_iter()
        .map(|row| PaperNode {
            id: row.get::<_, String>(0),
            title: row.get::<_, String>(1),
            primary_domain: row.get::<_, String>(2),
            citations_count: row.get::<_, i32>(3),
        })
        .collect();

    let edge_rows = client
        .query(
            "SELECT source_paper_id, target_paper_id \
             FROM citation_edges \
             ORDER BY source_paper_id ASC, target_paper_id ASC",
            &[],
        )
        .await
        .map_err(|e| format!("failed to query citation_edges: {e}"))?;

    let edges: Vec<(String, String)> = edge_rows
        .into_iter()
        .map(|row| (row.get::<_, String>(0), row.get::<_, String>(1)))
        .collect();

    Ok(DirectedGraph::from_papers_and_edges(papers, &edges))
}

/// Persist `paper_graph_layout` (DELETE + batched INSERT in chunks of 1,000) and upsert
/// `graph_summaries` (`id = 'global'`) atomically in a single PostgreSQL transaction with
/// one `computed_at` timestamp per run.
pub async fn write_analytics_to_db(
    client: &mut Client,
    output: &GraphAnalyticsOutput,
    computed_at: DateTime<Utc>,
) -> Result<(), String> {
    if output.layouts.is_empty() {
        info!("Empty corpus — skipping database writes cleanly.");
        return Ok(());
    }

    let tx = client
        .transaction()
        .await
        .map_err(|e| format!("failed to begin transaction: {e}"))?;

    tx.execute("DELETE FROM paper_graph_layout", &[])
        .await
        .map_err(|e| format!("failed to clear paper_graph_layout: {e}"))?;

    let insert_stmt = tx
        .prepare(
            "INSERT INTO paper_graph_layout ( \
                paper_id, x, y, community_id, in_degree, out_degree, pagerank, in_giant_component, computed_at \
             ) \
             SELECT * FROM UNNEST( \
                $1::text[], $2::float8[], $3::float8[], $4::int4[], $5::int4[], \
                $6::int4[], $7::float8[], $8::bool[], $9::timestamptz[] \
             )",
        )
        .await
        .map_err(|e| format!("failed to prepare layout batch insert: {e}"))?;

    for chunk in output.layouts.chunks(DB_INSERT_BATCH_SIZE) {
        let len = chunk.len();
        let mut paper_ids = Vec::with_capacity(len);
        let mut xs = Vec::with_capacity(len);
        let mut ys = Vec::with_capacity(len);
        let mut comm_ids = Vec::with_capacity(len);
        let mut in_degs = Vec::with_capacity(len);
        let mut out_degs = Vec::with_capacity(len);
        let mut pageranks = Vec::with_capacity(len);
        let mut giants = Vec::with_capacity(len);
        let mut timestamps = Vec::with_capacity(len);

        for row in chunk {
            paper_ids.push(row.paper_id.as_str());
            xs.push(row.x);
            ys.push(row.y);
            comm_ids.push(row.community_id);
            in_degs.push(row.in_degree);
            out_degs.push(row.out_degree);
            pageranks.push(row.pagerank);
            giants.push(row.in_giant_component);
            timestamps.push(computed_at);
        }

        tx.execute(
            &insert_stmt,
            &[
                &paper_ids,
                &xs,
                &ys,
                &comm_ids,
                &in_degs,
                &out_degs,
                &pageranks,
                &giants,
                &timestamps,
            ],
        )
        .await
        .map_err(|e| format!("failed to insert paper_graph_layout batch: {e}"))?;
    }

    let summary: &GraphSummaryRow = &output.summary;
    let comm_dist_json = serde_json::to_value(&summary.community_distribution)
        .map_err(|e| format!("failed to serialize community_distribution: {e}"))?;

    tx.execute(
        "INSERT INTO graph_summaries ( \
            id, node_count, edge_count, modularity, avg_degree, avg_clustering, \
            homophily, giant_component_size, community_distribution, computed_at \
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) \
         ON CONFLICT (id) DO UPDATE SET \
            node_count = EXCLUDED.node_count, \
            edge_count = EXCLUDED.edge_count, \
            modularity = EXCLUDED.modularity, \
            avg_degree = EXCLUDED.avg_degree, \
            avg_clustering = EXCLUDED.avg_clustering, \
            homophily = EXCLUDED.homophily, \
            giant_component_size = EXCLUDED.giant_component_size, \
            community_distribution = EXCLUDED.community_distribution, \
            computed_at = EXCLUDED.computed_at",
        &[
            &summary.id,
            &summary.node_count,
            &summary.edge_count,
            &summary.modularity,
            &summary.avg_degree,
            &summary.avg_clustering,
            &summary.homophily,
            &summary.giant_component_size,
            &comm_dist_json,
            &computed_at,
        ],
    )
    .await
    .map_err(|e| format!("failed to upsert graph_summaries: {e}"))?;

    tx.commit()
        .await
        .map_err(|e| format!("failed to commit graph analytics transaction: {e}"))?;

    Ok(())
}

/// Read back `graph_summaries` (`id = 'global'`) and all `paper_graph_layout` rows ordered by `paper_id ASC`.
pub async fn read_back_persisted_state(
    client: &Client,
) -> Result<(Option<(GraphSummaryRow, DateTime<Utc>)>, Vec<(LayoutRow, DateTime<Utc>)>), String> {
    let summary_opt = client
        .query_opt(
            "SELECT id, node_count, edge_count, modularity, avg_degree, avg_clustering, \
                    homophily, giant_component_size, community_distribution, computed_at \
             FROM graph_summaries WHERE id = 'global'",
            &[],
        )
        .await
        .map_err(|e| format!("failed to read graph_summaries: {e}"))?;

    let summary = match summary_opt {
        Some(row) => {
            let comm_val: serde_json::Value = row.get(8);
            let comm_dist = serde_json::from_value(comm_val)
                .map_err(|e| format!("invalid community_distribution JSON: {e}"))?;
            let computed_at: DateTime<Utc> = row.get(9);
            Some((
                GraphSummaryRow {
                    id: row.get(0),
                    node_count: row.get(1),
                    edge_count: row.get(2),
                    modularity: row.get(3),
                    avg_degree: row.get(4),
                    avg_clustering: row.get(5),
                    homophily: row.get(6),
                    giant_component_size: row.get(7),
                    community_distribution: comm_dist,
                },
                computed_at,
            ))
        }
        None => None,
    };

    let layout_rows = client
        .query(
            "SELECT paper_id, x, y, community_id, in_degree, out_degree, pagerank, in_giant_component, computed_at \
             FROM paper_graph_layout \
             ORDER BY paper_id ASC",
            &[],
        )
        .await
        .map_err(|e| format!("failed to read paper_graph_layout: {e}"))?;

    let layouts = layout_rows
        .into_iter()
        .map(|row| {
            let ts: DateTime<Utc> = row.get(8);
            (
                LayoutRow {
                    paper_id: row.get(0),
                    x: row.get(1),
                    y: row.get(2),
                    community_id: row.get(3),
                    in_degree: row.get(4),
                    out_degree: row.get(5),
                    pagerank: row.get(6),
                    in_giant_component: row.get(7),
                },
                ts,
            )
        })
        .collect();

    Ok((summary, layouts))
}
