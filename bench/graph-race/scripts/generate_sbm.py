"""Deterministic Planted-Community Synthetic Scale Graph Generator (seed=42).

Generates an LFR-inspired heterogeneous-degree Stochastic Block Model (SBM) with:
- 100,000 nodes across 50 planted ground-truth communities (heterogeneous sizes)
- ~350,000 directed citation-like edges (~75% intra-community, ~25% inter-community bridges)
- Localized intra-community triadic structure so clustering coefficient is realistic (~0.08-0.15)
- ~1.5% isolated nodes to verify non-trivial giant-component detection

All randomness is seeded deterministically with seed=42.
"""

import argparse
import json
import time
from pathlib import Path

import numpy as np


def generate_sbm(
    out_dir: Path,
    num_nodes: int = 100_000,
    target_edges: int = 350_000,
    num_communities: int = 50,
    mixing_mu: float = 0.25,
    isolated_fraction: float = 0.015,
    seed: int = 42,
) -> dict:
    t0 = time.perf_counter()
    out_dir.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(seed)

    # 1. Heterogeneous community sizes (log-normal skew, mimicking academic subfields)
    raw_sizes = rng.lognormal(mean=0.0, sigma=0.45, size=num_communities)
    sizes = np.maximum(200, np.floor(raw_sizes / raw_sizes.sum() * num_nodes).astype(np.int64))
    diff = num_nodes - int(sizes.sum())
    sizes[0] += diff

    comm_of = np.empty(num_nodes, dtype=np.int32)
    offsets = np.zeros(num_communities + 1, dtype=np.int64)
    cursor = 0
    for cid, sz in enumerate(sizes):
        comm_of[cursor : cursor + sz] = cid
        offsets[cid] = cursor
        cursor += int(sz)
    offsets[num_communities] = num_nodes

    # Mark ~1.5% tail nodes in each community as isolated (non-giant-component test)
    active_mask = np.ones(num_nodes, dtype=bool)
    for cid in range(num_communities):
        start, end = int(offsets[cid]), int(offsets[cid + 1])
        n_iso = max(1, int((end - start) * isolated_fraction))
        active_mask[end - n_iso : end] = False

    # 2. Power-law citation propensity weights per node (hubs & long tail)
    weights = np.clip(1.0 + rng.pareto(2.4, size=num_nodes), 1.0, 45.0)
    weights[~active_mask] = 0.0
    citations = np.round(weights * 25.0).astype(np.int64)

    # Split target edges:
    # - 55% intra-community random preferential edges (community backbone)
    # - 20% intra-community local-window edges (creates realistic clustering / triangles)
    # - 25% inter-community bridge edges (cross-domain citations)
    intra_total = int(target_edges * (1.0 - mixing_mu))
    intra_local = int(target_edges * 0.20)
    intra_pref = intra_total - intra_local
    inter_total = target_edges - intra_total

    src_parts: list[np.ndarray] = []
    dst_parts: list[np.ndarray] = []

    # Oversample slightly (1.08x) before deduplication to hit ~target_edges cleanly
    oversample = 1.08
    active_counts = np.array(
        [int(active_mask[offsets[c] : offsets[c + 1]].sum()) for c in range(num_communities)],
        dtype=np.float64,
    )
    comm_shares = active_counts / active_counts.sum()

    for cid in range(num_communities):
        start, end = int(offsets[cid]), int(offsets[cid + 1])
        active_nodes = np.arange(start, end, dtype=np.int64)[active_mask[start:end]]
        n_act = len(active_nodes)
        if n_act < 4:
            continue
        p = weights[active_nodes]
        p = p / p.sum()

        # Preferential intra-community edges
        m_pref = int(round(intra_pref * comm_shares[cid] * oversample))
        if m_pref > 0:
            u = rng.choice(active_nodes, size=m_pref, replace=True)
            v = rng.choice(active_nodes, size=m_pref, replace=True, p=p)
            src_parts.append(u)
            dst_parts.append(v)

        # Localized small-window intra-community edges (induces realistic triangles/clustering)
        m_loc = int(round(intra_local * comm_shares[cid] * oversample))
        if m_loc > 0:
            u_pos = rng.integers(0, n_act, size=m_loc)
            delta = rng.integers(1, min(14, n_act), size=m_loc)
            v_pos = (u_pos + delta) % n_act
            src_parts.append(active_nodes[u_pos])
            dst_parts.append(active_nodes[v_pos])

    # Inter-community bridge edges
    active_all = np.flatnonzero(active_mask).astype(np.int64)
    p_all = weights[active_all]
    p_all = p_all / p_all.sum()
    m_inter = int(round(inter_total * oversample))
    u_inter = rng.choice(active_all, size=m_inter, replace=True)
    v_inter = rng.choice(active_all, size=m_inter, replace=True, p=p_all)
    diff_comm = comm_of[u_inter] != comm_of[v_inter]
    src_parts.append(u_inter[diff_comm])
    dst_parts.append(v_inter[diff_comm])

    src = np.concatenate(src_parts)
    dst = np.concatenate(dst_parts)

    # Remove self-loops and duplicate directed edges deterministically
    non_self = src != dst
    src = src[non_self]
    dst = dst[non_self]

    keys = src.astype(np.int64) * num_nodes + dst.astype(np.int64)
    _, unique_idx = np.unique(keys, return_index=True)
    unique_idx.sort()
    src = src[unique_idx]
    dst = dst[unique_idx]

    # Trim smoothly to target_edges if oversampling exceeded target
    if len(src) > target_edges:
        keep_idx = rng.choice(len(src), size=target_edges, replace=False)
        keep_idx.sort()
        src = src[keep_idx]
        dst = dst[keep_idx]

    # Sort edges by (src, dst) for deterministic representation
    order = np.lexsort((dst, src))
    src = src[order]
    dst = dst[order]

    planted_homophily = float(np.mean(comm_of[src] == comm_of[dst])) if len(src) else 0.0

    with (out_dir / "nodes.tsv").open("w", encoding="utf-8") as f:
        lines = [
            f"{i}\tS{i:06d}\t{int(comm_of[i])}\t{int(citations[i])}\n"
            for i in range(num_nodes)
        ]
        f.writelines(lines)

    with (out_dir / "edges.tsv").open("w", encoding="utf-8") as f:
        lines = [f"{int(u)}\t{int(v)}\n" for u, v in zip(src, dst, strict=True)]
        f.writelines(lines)

    meta = {
        "name": "synthetic_sbm_100k",
        "seed": seed,
        "node_count": num_nodes,
        "edge_count": int(len(src)),
        "num_planted_communities": num_communities,
        "mixing_mu": mixing_mu,
        "planted_homophily": round(planted_homophily, 4),
        "has_ground_truth": True,
        "generation_sec": round(time.perf_counter() - t0, 3),
    }
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    return meta


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate deterministic 100k-node SBM graph")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--nodes", type=int, default=100_000)
    parser.add_argument("--edges", type=int, default=350_000)
    parser.add_argument("--communities", type=int, default=50)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    meta = generate_sbm(
        out_dir=args.out,
        num_nodes=args.nodes,
        target_edges=args.edges,
        num_communities=args.communities,
        seed=args.seed,
    )
    print(json.dumps(meta, indent=2))


if __name__ == "__main__":
    main()
