"""Export the real DiscoverScholars citation graph from local PostgreSQL into TSV format.

Reads `papers` and `citation_edges` directly (read-only) without modifying any database state
or backend code. Uses DATABASE_URL env var (defaulting to local Homebrew PostgreSQL).
"""

import argparse
import json
import os
from pathlib import Path

import psycopg


def normalize_pg_url(url: str) -> str:
    if url.startswith("postgresql+psycopg://"):
        return "postgresql://" + url[len("postgresql+psycopg://") :]
    return url


def export_real_corpus(out_dir: Path, database_url: str) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    dsn = normalize_pg_url(database_url)

    with psycopg.connect(dsn) as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, primary_domain, COALESCE(citations_count, 0)
            FROM papers
            ORDER BY id ASC
            """
        )
        paper_rows = cur.fetchall()

        cur.execute(
            """
            SELECT source_paper_id, target_paper_id
            FROM citation_edges
            ORDER BY source_paper_id ASC, target_paper_id ASC
            """
        )
        edge_rows = cur.fetchall()

    domains = sorted({row[1] for row in paper_rows})
    domain_to_idx = {d: i for i, d in enumerate(domains)}
    id_to_idx = {row[0]: i for i, row in enumerate(paper_rows)}

    # Match backend/ml/graph_analytics.py lines 139-141: keep in-corpus non-self-loop directed edges
    seen_edges: set[tuple[int, int]] = set()
    clean_edges: list[tuple[int, int]] = []
    for src_id, dst_id in edge_rows:
        u = id_to_idx.get(src_id)
        v = id_to_idx.get(dst_id)
        if u is not None and v is not None and u != v and (u, v) not in seen_edges:
            seen_edges.add((u, v))
            clean_edges.append((u, v))

    with (out_dir / "nodes.tsv").open("w", encoding="utf-8") as f:
        for idx, (pid, domain, citations) in enumerate(paper_rows):
            f.write(f"{idx}\t{pid}\t{domain_to_idx[domain]}\t{int(citations)}\n")

    with (out_dir / "edges.tsv").open("w", encoding="utf-8") as f:
        for u, v in clean_edges:
            f.write(f"{u}\t{v}\n")

    meta = {
        "name": "real_corpus",
        "node_count": len(paper_rows),
        "edge_count": len(clean_edges),
        "has_ground_truth": False,
        "labels": domains,
    }
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    return meta


def main() -> None:
    parser = argparse.ArgumentParser(description="Export real DiscoverScholars citation graph")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument(
        "--database-url",
        default=os.environ.get("DATABASE_URL", "postgresql://localhost:5432/discoverscholars"),
    )
    args = parser.parse_args()
    meta = export_real_corpus(args.out, args.database_url)
    print(json.dumps(meta, indent=2))


if __name__ == "__main__":
    main()
