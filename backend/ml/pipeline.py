"""End-to-End Reproducible OpenAlex Ingestion, Embedding, Genome & Graph Pipeline.

Processes domains one-by-one in chunks of 400 works so large multi-domain fills (up to ~80k+
papers) remain bounded in RAM while preserving cross-domain citation-edge linking via a
lightweight `(paper_id, references)` second pass.

Usage:
    python -m ml.pipeline --per-domain 300
    python -m ml.pipeline --per-domain 250 --skip-graph
    python -m ml.pipeline --per-domain 5000 --domains "Robotics and Autonomous Systems,Software Engineering" --skip-graph
"""

import argparse
import json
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
from sqlalchemy.orm import Session

from ml.graph_analytics import compute_and_store_graph_layout

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("ml.pipeline")

INGEST_CHUNK_SIZE = 400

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
    "Robotics and Autonomous Systems": [
        ("robotics autonomous systems motion planning manipulation", "cited_by_count:desc"),
        ("embodied AI robot learning humanoid navigation", "publication_date:desc"),
    ],
    "Cybersecurity and Privacy": [
        ("cybersecurity intrusion detection cryptography privacy", "cited_by_count:desc"),
        ("large language model security adversarial privacy preserving", "publication_date:desc"),
    ],
    "Data Science and Databases": [
        ("database systems query optimization distributed data processing", "cited_by_count:desc"),
        ("vector database lakehouse data engineering streaming analytics", "publication_date:desc"),
    ],
    "Human-Computer Interaction": [
        ("human computer interaction usability user experience interface design", "cited_by_count:desc"),
        ("human AI collaboration interactive systems accessibility virtual reality", "publication_date:desc"),
    ],
    "Software Engineering": [
        ("software engineering automated testing program analysis bug detection", "cited_by_count:desc"),
        ("code generation LLM software verification static analysis devops", "publication_date:desc"),
    ],
    "Materials and Computational Physics": [
        ("materials science density functional theory computational physics", "cited_by_count:desc"),
        ("machine learning interatomic potentials crystal structure discovery", "publication_date:desc"),
    ],
    "Medicine and Health Informatics": [
        ("medical informatics clinical prediction electronic health records", "cited_by_count:desc"),
        ("medical AI clinical language model diagnostics", "publication_date:desc"),
    ],
    "Mathematics and Statistics": [
        ("statistical inference convex optimization probability theory stochastic", "cited_by_count:desc"),
        ("high dimensional statistics causal inference bayesian neural differential equations", "publication_date:desc"),
    ],
}


def resolve_target_domains(domains_csv: str | None) -> list[str]:
    """Parse an optional comma-separated `--domains` filter and validate against CANONICAL_DOMAINS."""
    if not domains_csv or not domains_csv.strip():
        return list(CANONICAL_DOMAINS)

    requested = [d.strip() for d in domains_csv.split(",") if d.strip()]
    unknown = [d for d in requested if d not in CANONICAL_DOMAINS]
    if unknown:
        raise ValueError(
            f"Unknown domain(s): {unknown}. Valid CANONICAL_DOMAINS: {CANONICAL_DOMAINS}"
        )
    # Deduplicate while preserving requested order
    return list(dict.fromkeys(requested))


def _load_existing_doi_map(db: Session) -> dict[str, str]:
    rows = db.execute(
        select(Paper.id, Paper.doi).where(Paper.doi.is_not(None), Paper.doi != "")
    ).all()
    doi_to_id: dict[str, str] = {}
    for pid, doi in rows:
        if isinstance(doi, str) and doi.strip():
            doi_to_id[doi.strip().lower()] = pid
    return doi_to_id


def run_seed_pipeline(
    per_domain: int = 300,
    domains: list[str] | None = None,
    compute_genomes: bool = False,
    skip_graph: bool = False,
    db_session: Session | None = None,
) -> dict[str, Any]:
    """Fetch, deduplicate, embed, and upsert OpenAlex works domain-by-domain in chunks of 400."""
    start = time.perf_counter()
    target_domains = list(domains) if domains is not None else list(CANONICAL_DOMAINS)

    foundational_quota = int(per_domain * 0.7)
    recent_quota = max(1, per_domain - foundational_quota)

    owns_session = db_session is None
    db = db_session if db_session is not None else SessionLocal()

    try:
        # Track seen work IDs and lowercase DOIs across domains (and against existing DB rows)
        seen_ids: set[str] = set()
        doi_to_paper_id = _load_existing_doi_map(db)

        # Lightweight (paper_id, references) store kept for second-pass cross-domain citation linking
        citation_refs: list[tuple[str, list[str]]] = []

        total_fetched = 0
        total_inserted = 0
        total_updated = 0
        total_inline_edges = 0
        per_domain_stats: dict[str, dict[str, Any]] = {}

        for domain in target_domains:
            dom_start = time.perf_counter()
            queries = DOMAIN_SEARCH_QUERIES[domain]
            logger.info("Fetching OpenAlex works for domain '%s' (target=%d)...", domain, per_domain)

            domain_works: list[dict[str, Any]] = []
            skipped_dup_doi = 0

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
                    wid = w["id"]
                    if wid in seen_ids:
                        continue
                    doi_norm = w["doi"].strip().lower() if w.get("doi") else None
                    if doi_norm:
                        existing_pid = doi_to_paper_id.get(doi_norm)
                        if existing_pid is not None and existing_pid != wid:
                            skipped_dup_doi += 1
                            continue
                        doi_to_paper_id[doi_norm] = wid

                    seen_ids.add(wid)
                    domain_works.append(w)

            dom_fetched = len(domain_works)
            dom_inserted = 0
            dom_updated = 0
            dom_edges = 0

            # Ingest this domain immediately in chunks of 400 so memory stays bounded
            for i in range(0, dom_fetched, INGEST_CHUNK_SIZE):
                chunk = domain_works[i : i + INGEST_CHUNK_SIZE]
                stats = upsert_parsed_works(
                    db,
                    chunk,
                    compute_embeddings=True,
                    compute_genomes=compute_genomes,
                )
                dom_inserted += stats.inserted
                dom_updated += stats.updated
                dom_edges += stats.edges_added
                logger.info(
                    "  [%s] chunk %d-%d: inserted=%d updated=%d edges=%d",
                    domain,
                    i,
                    min(i + INGEST_CHUNK_SIZE, dom_fetched),
                    stats.inserted,
                    stats.updated,
                    stats.edges_added,
                )

            # Retain only lightweight (paper_id, references) for cross-domain citation linking
            for w in domain_works:
                refs = w.get("references")
                if refs:
                    citation_refs.append((w["id"], list(refs)))

            # Release full work payloads for this domain before moving to the next
            domain_works.clear()

            total_fetched += dom_fetched
            total_inserted += dom_inserted
            total_updated += dom_updated
            total_inline_edges += dom_edges

            dom_elapsed = round(time.perf_counter() - dom_start, 2)
            per_domain_stats[domain] = {
                "fetched": dom_fetched,
                "inserted": dom_inserted,
                "updated": dom_updated,
                "skipped_dup_doi": skipped_dup_doi,
                "inline_edges_added": dom_edges,
                "elapsed_sec": dom_elapsed,
            }
            logger.info(
                "  -> Completed '%s' in %.2fs: fetched=%d inserted=%d updated=%d dup_doi_skipped=%d",
                domain,
                dom_elapsed,
                dom_fetched,
                dom_inserted,
                dom_updated,
                skipped_dup_doi,
            )

        # Second pass: link cross-domain citation edges now that all new papers exist in Postgres
        corpus_ids = set(db.scalars(select(Paper.id)).all())
        edge_rows: list[dict[str, str]] = []
        seen_edges: set[tuple[str, str]] = set()
        for src, refs in citation_refs:
            if src not in corpus_ids:
                continue
            for ref in refs:
                if ref != src and ref in corpus_ids and (src, ref) not in seen_edges:
                    seen_edges.add((src, ref))
                    edge_rows.append({"source_paper_id": src, "target_paper_id": ref})

        second_pass_edges = 0
        if edge_rows:
            for i in range(0, len(edge_rows), 1000):
                stmt = pg_insert(CitationEdge).values(edge_rows[i : i + 1000])
                stmt = stmt.on_conflict_do_nothing(
                    index_elements=["source_paper_id", "target_paper_id"]
                )
                res = db.execute(stmt)
                second_pass_edges += int(res.rowcount or 0)
            db.commit()

        logger.info(
            "Second-pass citation linking added %d new edges (inline=%d, total unique candidate edges=%d)",
            second_pass_edges,
            total_inline_edges,
            len(edge_rows),
        )

        graph_stats: dict[str, Any] | None = None
        if not skip_graph:
            graph_stats = compute_and_store_graph_layout(db)
        else:
            logger.info("Skipping graph layout recomputation (--skip-graph); graph tables are now stale.")

        elapsed = round(time.perf_counter() - start, 2)
        summary = {
            "elapsed_sec": elapsed,
            "per_domain_target": per_domain,
            "domains_run": len(target_domains),
            "compute_genomes": compute_genomes,
            "graph_recomputed": not skip_graph,
            "fetched": total_fetched,
            "inserted": total_inserted,
            "updated": total_updated,
            "inline_edges_added": total_inline_edges,
            "second_pass_edges_added": second_pass_edges,
            "total_new_edges_added": total_inline_edges + second_pass_edges,
            "per_domain": per_domain_stats,
            "graph": graph_stats,
        }
        logger.info("Pipeline finished in %.2fs", elapsed)
        return summary
    finally:
        if owns_session:
            db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="DiscoverScholars 16-Domain OpenAlex ML Pipeline")
    parser.add_argument(
        "--per-domain",
        type=int,
        default=300,
        help="Target papers to fetch per canonical domain (default: 300)",
    )
    parser.add_argument(
        "--domains",
        type=str,
        default=None,
        help="Optional comma-separated subset of canonical domains to ingest.",
    )
    parser.add_argument(
        "--compute-genomes",
        action="store_true",
        default=False,
        help="Eagerly compute local Paper Genomes during seed (OFF by default; computed lazily on paper open).",
    )
    parser.add_argument(
        "--skip-graph",
        action="store_true",
        default=False,
        help="Skip Python graph layout recomputation at the end of ingestion (use Rust graph-engine separately).",
    )
    args = parser.parse_args()
    target_domains = resolve_target_domains(args.domains)
    summary = run_seed_pipeline(
        per_domain=args.per_domain,
        domains=target_domains,
        compute_genomes=args.compute_genomes,
        skip_graph=args.skip_graph,
    )
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
