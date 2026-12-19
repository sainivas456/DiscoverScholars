import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from itertools import combinations
from typing import Any

import numpy as np
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import (
    Author,
    CitationEdge,
    CoauthorshipEdge,
    Paper,
    PaperAuthor,
    PaperGenome,
)
from app.services.embedding_service import build_paper_embedding_text, embed_texts
from app.services.genome_service import compute_local_genome_from_vector

logger = logging.getLogger(__name__)


@dataclass
class UpsertStats:
    fetched: int
    inserted: int
    updated: int
    edges_added: int
    inserted_papers: list[Paper]


def upsert_parsed_works(
    db: Session,
    works: list[dict[str, Any]],
    compute_embeddings: bool = True,
    compute_genomes: bool = True,
) -> UpsertStats:
    """Idempotently ingest OpenAlex works into Postgres (papers, authors, edges, embeddings, genomes)."""
    if not works:
        return UpsertStats(0, 0, 0, 0, [])

    # Deduplicate by work ID within batch
    deduped: dict[str, dict[str, Any]] = {}
    for w in works:
        if w and w.get("id"):
            deduped[w["id"]] = w
    batch = list(deduped.values())
    work_ids = list(deduped.keys())

    existing_papers = {
        p.id: p for p in db.scalars(select(Paper).where(Paper.id.in_(work_ids))).all()
    }

    # Embed papers that are new or missing embeddings
    texts_to_embed: list[str] = []
    embed_ids: list[str] = []
    if compute_embeddings:
        for w in batch:
            ex = existing_papers.get(w["id"])
            if ex is None or ex.embedding is None:
                embed_ids.append(w["id"])
                texts_to_embed.append(
                    build_paper_embedding_text(
                        w["title"], w.get("abstract", ""), w["primary_domain"], w.get("topics", [])
                    )
                )

    vectors_by_id: dict[str, np.ndarray] = {}
    if texts_to_embed:
        logger.info("Embedding %d papers...", len(texts_to_embed))
        mat = embed_texts(texts_to_embed, batch_size=64)
        for pid, vec in zip(embed_ids, mat, strict=True):
            vectors_by_id[pid] = vec

    inserted = 0
    updated = 0
    inserted_papers: list[Paper] = []

    for w in batch:
        pid = w["id"]
        vec = vectors_by_id.get(pid)
        existing = existing_papers.get(pid)
        if existing is None:
            paper = Paper(
                id=pid,
                title=w["title"],
                abstract=w.get("abstract", ""),
                year=w["year"],
                publication_date=w.get("publication_date"),
                citations_count=w.get("citations_count", 0),
                primary_domain=w["primary_domain"],
                topics=w.get("topics", []),
                authors_display=w.get("authors_display", []),
                venue=w.get("venue"),
                doi=w.get("doi"),
                landing_url=w.get("landing_url"),
                pdf_url=w.get("pdf_url"),
                embedding=vec.tolist() if vec is not None else None,
            )
            db.add(paper)
            existing_papers[pid] = paper
            inserted_papers.append(paper)
            inserted += 1
        else:
            existing.citations_count = max(existing.citations_count, w.get("citations_count", 0))
            if not existing.abstract and w.get("abstract"):
                existing.abstract = w["abstract"]
            if not existing.pdf_url and w.get("pdf_url"):
                existing.pdf_url = w["pdf_url"]
            if not existing.landing_url and w.get("landing_url"):
                existing.landing_url = w["landing_url"]
            if not existing.topics and w.get("topics"):
                existing.topics = w["topics"]
            if vec is not None and existing.embedding is None:
                existing.embedding = vec.tolist()
            updated += 1

    db.flush()

    # Upsert Authors & PaperAuthors + CoauthorshipEdges
    author_records: dict[str, dict[str, Any]] = {}
    paper_author_rows: list[dict[str, Any]] = []
    coauthor_pair_counts: dict[tuple[str, str], int] = {}

    for w in batch:
        pid = w["id"]
        w_authors = w.get("authors") or []
        author_ids_for_paper: list[str] = []
        for a in w_authors:
            aid = a["id"]
            if aid not in author_records:
                author_records[aid] = {
                    "id": aid,
                    "name": a["name"][:255],
                    "institution": a["institution"][:255] if a.get("institution") else None,
                }
            paper_author_rows.append(
                {"paper_id": pid, "author_id": aid, "author_position": int(a.get("position", 0))}
            )
            if aid not in author_ids_for_paper:
                author_ids_for_paper.append(aid)

        # Pairwise co-authorship edges (cap at first 10 authors per paper to prevent mega-collaboration blowup)
        for a1, a2 in combinations(sorted(author_ids_for_paper[:10]), 2):
            coauthor_pair_counts[(a1, a2)] = coauthor_pair_counts.get((a1, a2), 0) + 1

    if author_records:
        author_list = list(author_records.values())
        for i in range(0, len(author_list), 500):
            stmt = pg_insert(Author).values(author_list[i : i + 500])
            stmt = stmt.on_conflict_do_nothing(index_elements=["id"])
            db.execute(stmt)

    if paper_author_rows:
        for i in range(0, len(paper_author_rows), 1000):
            stmt = pg_insert(PaperAuthor).values(paper_author_rows[i : i + 1000])
            stmt = stmt.on_conflict_do_nothing(index_elements=["paper_id", "author_id"])
            db.execute(stmt)

    if coauthor_pair_counts:
        co_rows = [
            {"author_a_id": a1, "author_b_id": a2, "weight": weight}
            for (a1, a2), weight in coauthor_pair_counts.items()
        ]
        for i in range(0, len(co_rows), 1000):
            stmt = pg_insert(CoauthorshipEdge).values(co_rows[i : i + 1000])
            stmt = stmt.on_conflict_do_update(
                index_elements=["author_a_id", "author_b_id"],
                set_={"weight": CoauthorshipEdge.weight + stmt.excluded.weight},
            )
            db.execute(stmt)

    # Citation edges restricted to papers present in our Postgres corpus
    all_corpus_ids = set(db.scalars(select(Paper.id)).all())
    citation_rows: list[dict[str, str]] = []
    seen_edges: set[tuple[str, str]] = set()
    for w in batch:
        src = w["id"]
        for ref in w.get("references") or []:
            if ref != src and ref in all_corpus_ids and (src, ref) not in seen_edges:
                seen_edges.add((src, ref))
                citation_rows.append({"source_paper_id": src, "target_paper_id": ref})

    edges_added = 0
    if citation_rows:
        for i in range(0, len(citation_rows), 1000):
            chunk = citation_rows[i : i + 1000]
            stmt = pg_insert(CitationEdge).values(chunk)
            stmt = stmt.on_conflict_do_nothing(
                index_elements=["source_paper_id", "target_paper_id"]
            )
            res = db.execute(stmt)
            edges_added += int(res.rowcount or 0)

    # Compute local baseline Paper Genomes for new papers without a cached genome
    if compute_genomes:
        existing_genome_ids = set(
            db.scalars(select(PaperGenome.paper_id).where(PaperGenome.paper_id.in_(work_ids))).all()
        )
        model_label = get_settings().embedding_model_name.split("/")[-1]
        now = datetime.now(UTC)
        genome_rows: list[dict[str, Any]] = []
        for pid in work_ids:
            if pid in existing_genome_ids:
                continue
            paper = existing_papers.get(pid)
            if not paper:
                continue
            vec = vectors_by_id.get(pid)
            if vec is None and paper.embedding is not None:
                vec = np.asarray(paper.embedding, dtype=np.float32)
            if vec is None:
                continue
            categories, summary = compute_local_genome_from_vector(paper, vec)
            genome_rows.append(
                {
                    "paper_id": pid,
                    "categories": categories,
                    "summary": summary,
                    "source": "local_nlp",
                    "model_name": model_label,
                    "generated_at": now,
                }
            )
        if genome_rows:
            for i in range(0, len(genome_rows), 500):
                stmt = pg_insert(PaperGenome).values(genome_rows[i : i + 500])
                stmt = stmt.on_conflict_do_nothing(index_elements=["paper_id"])
                db.execute(stmt)

    db.commit()
    return UpsertStats(
        fetched=len(batch),
        inserted=inserted,
        updated=updated,
        edges_added=edges_added,
        inserted_papers=inserted_papers,
    )
