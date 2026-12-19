"""End-to-End Reproducible OpenAlex Ingestion, Embedding, Genome & Graph Pipeline.

Usage:
    python -m ml.pipeline --per-domain 300
"""

import argparse
import logging
import time
from typing import Any

from app.core.config import CANONICAL_DOMAINS
from app.db.models import CitationEdge, Paper
from app.db.session import SessionLocal
from app.services.ingest_service import upsert_parsed_works
from app.services.openalex_client import fetch_openalex_works
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from ml.graph_analytics import compute_and_store_graph_layout

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("ml.pipeline")

DOMAIN_SEARCH_QUERIES: dict[str, list[tuple[str, str]]] = {
    "Machine Learning": [
        ("machine learning deep learning neural networks", "cited_by_count:desc"),
        ("foundation models reinforcement learning self-supervised", "publication_date:desc"),
    ],
    "Natural Language Processing": [
        ("natural language processing transformer language models", "cited_by_count:desc"),
        ("large language model reasoning retrieval augmented generation", "publication_date:desc"),
    ],
    "Computer Vision": [
        ("computer vision convolutional neural network object detection", "cited_by_count:desc"),
        ("vision transformer diffusion image segmentation", "publication_date:desc"),
    ],
    "Graph Neural Networks": [
        ("graph neural network graph convolutional node embedding", "cited_by_count:desc"),
        ("graph transformer message passing knowledge graph", "publication_date:desc"),
    ],
    "Quantum Computing": [
        ("quantum computing quantum algorithm qubit error correction", "cited_by_count:desc"),
        ("variational quantum circuit fault tolerant quantum", "publication_date:desc"),
    ],
    "Bioinformatics": [
        ("bioinformatics genomics single cell RNA sequencing", "cited_by_count:desc"),
        ("protein folding alpha fold computational biology", "publication_date:desc"),
    ],
    "Neuroscience": [
        ("neuroscience brain neural circuits cortex fMRI", "cited_by_count:desc"),
        ("connectome synaptic plasticity computational neuroscience", "publication_date:desc"),
    ],
    "Climate Science": [
        ("climate change earth system modeling global warming", "cited_by_count:desc"),
        ("climate forecasting carbon emissions renewable energy", "publication_date:desc"),
    ],
}


def run_seed_pipeline(per_domain: int = 300) -> dict[str, Any]:
    start = time.perf_counter()
    all_works: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    foundational_quota = int(per_domain * 0.7)
    recent_quota = max(1, per_domain - foundational_quota)

    for domain in CANONICAL_DOMAINS:
        queries = DOMAIN_SEARCH_QUERIES[domain]
        logger.info("Fetching OpenAlex works for domain '%s' (target=%d)...", domain, per_domain)
        domain_added = 0

        for idx, (query, sort_order) in enumerate(queries):
            quota = foundational_quota if idx == 0 else recent_quota
            works = fetch_openalex_works(
                query=query,
                domain=domain,
                limit=quota,
                sort=sort_order,
                require_abstract=True,
            )
            for w in works:
                if w["id"] not in seen_ids:
                    seen_ids.add(w["id"])
                    all_works.append(w)
                    domain_added += 1
        logger.info("  -> Collected %d unique works for '%s'", domain_added, domain)

    logger.info("Total unique works fetched across %d domains: %d", len(CANONICAL_DOMAINS), len(all_works))

    db = SessionLocal()
    try:
        # Ingest in chunks to keep memory and SQL transactions responsive
        total_inserted = 0
        total_updated = 0
        for i in range(0, len(all_works), 400):
            chunk = all_works[i : i + 400]
            stats = upsert_parsed_works(
                db,
                chunk,
                compute_embeddings=True,
                compute_genomes=True,
            )
            total_inserted += stats.inserted
            total_updated += stats.updated
            logger.info(
                "Upserted chunk %d-%d: inserted=%d updated=%d",
                i,
                min(i + 400, len(all_works)),
                stats.inserted,
                stats.updated,
            )

        # Second pass for cross-chunk citation edges now that all papers exist in Postgres
        corpus_ids = set(db.scalars(select(Paper.id)).all())
        edge_rows: list[dict[str, str]] = []
        seen_edges: set[tuple[str, str]] = set()
        for w in all_works:
            src = w["id"]
            for ref in w.get("references") or []:
                if ref != src and ref in corpus_ids and (src, ref) not in seen_edges:
                    seen_edges.add((src, ref))
                    edge_rows.append({"source_paper_id": src, "target_paper_id": ref})

        total_edges = 0
        if edge_rows:
            for i in range(0, len(edge_rows), 1000):
                stmt = pg_insert(CitationEdge).values(edge_rows[i : i + 1000])
                stmt = stmt.on_conflict_do_nothing(
                    index_elements=["source_paper_id", "target_paper_id"]
                )
                res = db.execute(stmt)
                total_edges += int(res.rowcount or 0)
            db.commit()

        logger.info("Second-pass citation linking added %d edges (total unique candidate edges=%d)", total_edges, len(edge_rows))

        # Compute Louvain communities, PageRank, Homophily & 2D layout
        graph_stats = compute_and_store_graph_layout(db)
        elapsed = round(time.perf_counter() - start, 2)
        summary = {
            "elapsed_sec": elapsed,
            "fetched": len(all_works),
            "inserted": total_inserted,
            "updated": total_updated,
            "citation_edges_total": graph_stats.get("edge_count", 0),
            "graph": graph_stats,
        }
        logger.info("Pipeline finished in %.2fs: %s", elapsed, summary)
        return summary
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="DiscoverScholars 8-Domain OpenAlex ML Pipeline")
    parser.add_argument(
        "--per-domain",
        type=int,
        default=300,
        help="Target papers to fetch per canonical domain (default: 300 -> ~2,400 papers)",
    )
    args = parser.parse_args()
    run_seed_pipeline(per_domain=args.per_domain)


if __name__ == "__main__":
    main()
