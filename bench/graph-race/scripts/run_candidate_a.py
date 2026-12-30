"""Candidate A Benchmark Runner — Current Python (NetworkX + python-louvain + _community_force_layout).

Imports `_community_force_layout` directly from `backend/ml/graph_analytics.py` without modifying
any backend code, and runs the exact same community, metric, and layout logic on a TSV dataset.
"""

import argparse
import hashlib
import json
import sys
import time
from collections import Counter
from pathlib import Path

import community as community_louvain
import networkx as nx
from sklearn.metrics import normalized_mutual_info_score

REPO_ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO_ROOT / "backend"))

from ml.graph_analytics import _community_force_layout  # noqa: E402


def load_dataset(data_dir: Path):
    meta = json.loads((data_dir / "meta.json").read_text(encoding="utf-8"))
    G_dir = nx.DiGraph()
    label_by_id: dict[str, int] = {}
    citations_by_id: dict[str, int] = {}
    ordered_ids: list[str] = []

    with (data_dir / "nodes.tsv").open("r", encoding="utf-8") as f:
        for line in f:
            _idx, pid, label_s, cites_s = line.rstrip("\n").split("\t")
            G_dir.add_node(pid)
            label_by_id[pid] = int(label_s)
            citations_by_id[pid] = int(cites_s)
            ordered_ids.append(pid)

    with (data_dir / "edges.tsv").open("r", encoding="utf-8") as f:
        for line in f:
            u_s, v_s = line.rstrip("\n").split("\t")
            u = ordered_ids[int(u_s)]
            v = ordered_ids[int(v_s)]
            if u != v:
                G_dir.add_edge(u, v)

    return meta, G_dir, ordered_ids, label_by_id, citations_by_id


def run_candidate_a(data_dir: Path, seed: int = 42) -> dict:
    t_load0 = time.perf_counter()
    meta, G_dir, ordered_ids, label_by_id, citations_by_id = load_dataset(data_dir)
    load_sec = time.perf_counter() - t_load0

    t0 = time.perf_counter()
    G_undir = G_dir.to_undirected()
    node_count = G_dir.number_of_nodes()
    edge_count = G_dir.number_of_edges()

    # Exact logic from backend/ml/graph_analytics.py
    t_comm0 = time.perf_counter()
    if edge_count > 0:
        raw_partition = community_louvain.best_partition(G_undir, random_state=seed, resolution=1.0)
        modularity = float(community_louvain.modularity(raw_partition, G_undir))
    else:
        raw_partition = {pid: label_by_id[pid] for pid in ordered_ids}
        modularity = 0.0

    counts = Counter(raw_partition.values())
    ranked_ids = [cid for cid, _ in counts.most_common()]
    remap = {old: new for new, old in enumerate(ranked_ids)}
    partition = {pid: remap[cid] for pid, cid in raw_partition.items()}
    comm_sec = time.perf_counter() - t_comm0

    t_metrics0 = time.perf_counter()
    components = list(nx.connected_components(G_undir))
    giant_set = max(components, key=len) if components else set()
    giant_size = len(giant_set)

    try:
        pagerank = nx.pagerank(G_dir, alpha=0.85, max_iter=50)
    except Exception:
        pagerank = {pid: 1.0 / max(1, node_count) for pid in ordered_ids}

    avg_degree = float((2.0 * G_undir.number_of_edges()) / max(1, node_count))
    avg_clustering = (
        float(nx.average_clustering(G_undir))
        if edge_count > 0 and node_count <= 15000
        else 0.0
    )

    if edge_count > 0:
        same_domain = sum(1 for u, v in G_dir.edges() if label_by_id[u] == label_by_id[v])
        homophily = float(same_domain / edge_count)
    else:
        homophily = 0.0
    metrics_sec = time.perf_counter() - t_metrics0

    t_layout0 = time.perf_counter()
    coords = _community_force_layout(G_undir, partition, citations_by_id)
    layout_sec = time.perf_counter() - t_layout0

    total_compute_sec = time.perf_counter() - t0

    # Compute NMI vs ground truth if synthetic
    nmi = None
    if meta.get("has_ground_truth"):
        y_true = [label_by_id[pid] for pid in ordered_ids]
        y_pred = [partition[pid] for pid in ordered_ids]
        nmi = round(float(normalized_mutual_info_score(y_true, y_pred)), 4)

    # Coordinate bounds & determinism fingerprint
    xs = [coords[pid][0] for pid in ordered_ids]
    ys = [coords[pid][1] for pid in ordered_ids]
    h = hashlib.sha256()
    for pid in ordered_ids:
        x, y = coords[pid]
        h.update(f"{pid}:{partition[pid]}:{round(x,3)}:{round(y,3)}:{round(pagerank.get(pid,0.0),6)}\n".encode())

    return {
        "engine": "candidate_a_python_louvain",
        "dataset": meta["name"],
        "seed": seed,
        "node_count": node_count,
        "edge_count": edge_count,
        "modularity": round(modularity, 4),
        "homophily": round(homophily, 4),
        "nmi": nmi,
        "communities_count": len(counts),
        "giant_component_size": giant_size,
        "avg_degree": round(avg_degree, 3),
        "avg_clustering": round(avg_clustering, 4),
        "clustering_skipped": node_count > 15000,
        "coord_min": round(min(min(xs), min(ys)), 3) if xs else 0.0,
        "coord_max": round(max(max(xs), max(ys)), 3) if xs else 0.0,
        "load_sec": round(load_sec, 4),
        "comm_sec": round(comm_sec, 4),
        "metrics_sec": round(metrics_sec, 4),
        "layout_sec": round(layout_sec, 4),
        "total_compute_sec": round(total_compute_sec, 4),
        "output_hash": h.hexdigest()[:16],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Benchmark Candidate A (Python)")
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    result = run_candidate_a(args.input, seed=args.seed)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
