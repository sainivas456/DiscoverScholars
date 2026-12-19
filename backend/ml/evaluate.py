"""Offline ML Evaluation Harness for DiscoverScholars pgvector Recommendations.

Evaluates cosine nearest-neighbor similarity against held-out in-corpus citation references
using Precision@K, Recall@K, NDCG@K, and query latency percentiles (p50 / p95).
"""

import argparse
import json
import math
import time
from collections import defaultdict

import numpy as np
from app.db.models import CitationEdge, Paper
from app.db.session import SessionLocal
from sqlalchemy import select


def ndcg_at_k(true_set: set[str], preds: list[str], k: int) -> float:
    dcg = 0.0
    for idx, pid in enumerate(preds[:k]):
        if pid in true_set:
            dcg += 1.0 / math.log2(idx + 2)
    ideal_hits = min(len(true_set), k)
    idcg = sum(1.0 / math.log2(i + 2) for i in range(ideal_hits))
    return (dcg / idcg) if idcg > 0 else 0.0


def evaluate_recommendations(sample_size: int = 200) -> dict:
    db = SessionLocal()
    try:
        edges = list(db.execute(select(CitationEdge.source_paper_id, CitationEdge.target_paper_id)).all())
        refs_by_src: dict[str, set[str]] = defaultdict(set)
        for src, dst in edges:
            refs_by_src[src].add(dst)

        eval_ids = [pid for pid, refs in refs_by_src.items() if len(refs) >= 2][:sample_size]
        if not eval_ids:
            return {"evaluated_papers": 0, "message": "Not enough citation edges to evaluate."}

        ks = [1, 5, 10]
        prec: dict[int, list[float]] = {k: [] for k in ks}
        rec: dict[int, list[float]] = {k: [] for k in ks}
        ndcg: dict[int, list[float]] = {k: [] for k in ks}
        latencies_ms: list[float] = []

        for pid in eval_ids:
            paper = db.get(Paper, pid)
            if not paper or paper.embedding is None:
                continue
            true_refs = refs_by_src[pid]

            t0 = time.perf_counter()
            neighbors = list(
                db.scalars(
                    select(Paper.id)
                    .where(Paper.id != pid, Paper.embedding.is_not(None))
                    .order_by(Paper.embedding.cosine_distance(paper.embedding))
                    .limit(10)
                ).all()
            )
            latencies_ms.append((time.perf_counter() - t0) * 1000.0)

            for k in ks:
                hits = len(set(neighbors[:k]) & true_refs)
                prec[k].append(hits / k)
                rec[k].append(hits / len(true_refs))
                ndcg[k].append(ndcg_at_k(true_refs, neighbors, k))

        report = {
            "evaluated_papers": len(latencies_ms),
            "metrics": {
                f"k={k}": {
                    "precision": round(float(np.mean(prec[k])), 4) if prec[k] else 0.0,
                    "recall": round(float(np.mean(rec[k])), 4) if rec[k] else 0.0,
                    "ndcg": round(float(np.mean(ndcg[k])), 4) if ndcg[k] else 0.0,
                }
                for k in ks
            },
            "latency_ms": {
                "p50": round(float(np.percentile(latencies_ms, 50)), 2) if latencies_ms else 0.0,
                "p95": round(float(np.percentile(latencies_ms, 95)), 2) if latencies_ms else 0.0,
            },
        }
        return report
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate DiscoverScholars pgvector recommendations")
    parser.add_argument("--sample-size", type=int, default=200)
    args = parser.parse_args()
    report = evaluate_recommendations(sample_size=args.sample_size)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
