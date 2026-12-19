"""Graph Analytics & ForceAtlas2-Inspired Layout Pipeline for DiscoverScholars.

Computes Louvain modularity communities, Giant Component membership, PageRank,
average clustering, domain homophily, and 2D coordinates for WebGL Sigma.js rendering,
then persists results to PostgreSQL (`paper_graph_layout` & `graph_summaries`).
"""

import logging
import math
from collections import Counter, defaultdict
from datetime import UTC, datetime
from typing import Any

import community as community_louvain
import networkx as nx
import numpy as np
from app.db.models import CitationEdge, GraphSummary, Paper, PaperGraphLayout
from app.db.session import SessionLocal
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("ml.graph_analytics")


def _community_force_layout(
    G_undir: nx.Graph,
    partition: dict[str, int],
    citations_by_id: dict[str, int],
) -> dict[str, tuple[float, float]]:
    """Produce a crisp Gephi-like ForceAtlas2 clustered 2D layout quickly for 1k-15k nodes."""
    nodes = list(G_undir.nodes())
    if not nodes:
        return {}

    rng = np.random.default_rng(42)

    # Group nodes by Louvain community sorted largest-first
    comm_groups: dict[int, list[str]] = defaultdict(list)
    for n in nodes:
        comm_groups[partition.get(n, 0)].append(n)

    sorted_comms = sorted(comm_groups.items(), key=lambda kv: len(kv[1]), reverse=True)
    num_major = min(16, len(sorted_comms))

    # Place major communities on a golden-angle spiral so clusters separate cleanly
    centroids: dict[int, tuple[float, float]] = {}
    golden_angle = math.pi * (3.0 - math.sqrt(5.0))
    for rank, (cid, _members) in enumerate(sorted_comms):
        if rank < num_major:
            radius = 280.0 * math.sqrt((rank + 0.6) / max(1, num_major))
            angle = rank * golden_angle * 2.1
        else:
            radius = 340.0 + 140.0 * math.sqrt((rank - num_major + 1) / max(1, len(sorted_comms) - num_major))
            angle = rank * golden_angle
        centroids[cid] = (radius * math.cos(angle), radius * math.sin(angle))

    # Initialize positions tightly around each community centroid (hubs closer to center)
    pos: dict[str, np.ndarray] = {}
    for cid, members in sorted_comms:
        cx, cy = centroids[cid]
        spread = max(18.0, min(95.0, 5.5 * math.sqrt(len(members))))
        members_sorted = sorted(members, key=lambda nid: citations_by_id.get(nid, 0), reverse=True)
        for idx, nid in enumerate(members_sorted):
            # High-citation hubs sit near cluster core; leaf nodes radiate outward
            r = spread * math.sqrt((idx + 0.5) / max(1, len(members_sorted)))
            theta = rng.uniform(0, 2 * math.pi)
            pos[nid] = np.array([cx + r * math.cos(theta), cy + r * math.sin(theta)], dtype=np.float64)

    # Vectorized ForceAtlas2-style edge attraction + community gravity + gentle Barnes-Hut-like dispersion
    node_index = {n: i for i, n in enumerate(nodes)}
    coords = np.vstack([pos[n] for n in nodes])
    comm_centers = np.vstack([centroids[partition.get(n, 0)] for n in nodes])

    edges = [(node_index[u], node_index[v]) for u, v in G_undir.edges()]
    if edges:
        edge_arr = np.array(edges, dtype=np.int32)
        src_idx = edge_arr[:, 0]
        dst_idx = edge_arr[:, 1]
    else:
        src_idx = np.array([], dtype=np.int32)
        dst_idx = np.array([], dtype=np.int32)

    degrees = np.array([max(1, G_undir.degree(n)) for n in nodes], dtype=np.float64)
    step = 0.08
    for it in range(35):
        disp = np.zeros_like(coords)

        # Pull connected papers gently toward each other (bridge papers naturally span between clusters)
        if len(src_idx) > 0:
            diff = coords[dst_idx] - coords[src_idx]
            dist = np.linalg.norm(diff, axis=1, keepdims=True) + 1e-6
            pull = diff * np.minimum(1.0, dist / 90.0) * 0.22
            np.add.at(disp, src_idx, pull)
            np.add.at(disp, dst_idx, -pull)

        # Gravity toward own Louvain community centroid keeps modularity structure sharp
        disp += (comm_centers - coords) * 0.09

        # Local jitter/repulsion against immediate community mean to prevent collapse onto single pixel
        if it < 25:
            radial = coords - comm_centers
            r_norm = np.linalg.norm(radial, axis=1, keepdims=True) + 1e-6
            repel = (radial / r_norm) * (14.0 / np.sqrt(degrees)[:, None])
            disp += repel * 0.35

        # Cap max displacement per iteration for stability
        disp_norm = np.linalg.norm(disp, axis=1, keepdims=True) + 1e-6
        max_move = 24.0 * (1.0 - it / 40.0)
        coords += disp * np.minimum(1.0, max_move / disp_norm) * step * 10.0

    # Normalize coordinates cleanly into [-1000, 1000]
    coords -= coords.mean(axis=0, keepdims=True)
    max_abs = float(np.max(np.abs(coords))) if len(coords) else 1.0
    if max_abs > 0:
        coords = (coords / max_abs) * 1000.0

    return {nodes[i]: (float(coords[i, 0]), float(coords[i, 1])) for i in range(len(nodes))}


def compute_and_store_graph_layout(db: Session) -> dict[str, Any]:
    """Compute Louvain communities, centrality metrics, and 2D coordinates and save to Postgres."""
    papers = list(
        db.execute(
            select(Paper.id, Paper.title, Paper.primary_domain, Paper.citations_count)
        ).all()
    )
    if not papers:
        logger.warning("No papers found in database; skipping graph analytics.")
        return {"node_count": 0, "edge_count": 0}

    edges = list(
        db.execute(select(CitationEdge.source_paper_id, CitationEdge.target_paper_id)).all()
    )

    G_dir = nx.DiGraph()
    domain_by_id: dict[str, str] = {}
    citations_by_id: dict[str, int] = {}
    title_by_id: dict[str, str] = {}
    for pid, title, domain, cites in papers:
        G_dir.add_node(pid)
        domain_by_id[pid] = domain
        citations_by_id[pid] = int(cites or 0)
        title_by_id[pid] = title

    for src, dst in edges:
        if src in domain_by_id and dst in domain_by_id and src != dst:
            G_dir.add_edge(src, dst)

    G_undir = G_dir.to_undirected()
    node_count = G_dir.number_of_nodes()
    edge_count = G_dir.number_of_edges()
    logger.info("Computing graph analytics on %d nodes and %d directed edges...", node_count, edge_count)

    # Louvain community detection on undirected citation graph
    if edge_count > 0:
        raw_partition = community_louvain.best_partition(G_undir, random_state=42, resolution=1.0)
        modularity = float(community_louvain.modularity(raw_partition, G_undir))
    else:
        # Fallback: assign community by domain index if no edges yet
        domains = sorted(set(domain_by_id.values()))
        d_idx = {d: i for i, d in enumerate(domains)}
        raw_partition = {pid: d_idx[domain_by_id[pid]] for pid in domain_by_id}
        modularity = 0.0

    # Relabel community IDs by descending size (0 = largest community, 1 = second largest, ...)
    counts = Counter(raw_partition.values())
    ranked_ids = [cid for cid, _ in counts.most_common()]
    remap = {old: new for new, old in enumerate(ranked_ids)}
    partition = {pid: remap[cid] for pid, cid in raw_partition.items()}

    # Connected components & Giant Component
    components = list(nx.connected_components(G_undir))
    giant_set = max(components, key=len) if components else set()
    giant_size = len(giant_set)

    # Centrality & network statistics
    try:
        pagerank = nx.pagerank(G_dir, alpha=0.85, max_iter=50)
    except Exception:
        pagerank = {pid: 1.0 / max(1, node_count) for pid in domain_by_id}

    avg_degree = float((2.0 * G_undir.number_of_edges()) / max(1, node_count))
    avg_clustering = float(nx.average_clustering(G_undir)) if edge_count > 0 and node_count <= 15000 else 0.0

    # Domain homophily: share of citation edges within the same primary_domain
    if edge_count > 0:
        same_domain = sum(
            1 for u, v in G_dir.edges() if domain_by_id.get(u) == domain_by_id.get(v)
        )
        homophily = float(same_domain / edge_count)
    else:
        homophily = 0.0

    # Compute 2D coordinates
    coords = _community_force_layout(G_undir, partition, citations_by_id)

    # Persist paper_graph_layout rows
    now = datetime.now(UTC)
    db.execute(delete(PaperGraphLayout))
    layout_rows = [
        {
            "paper_id": pid,
            "x": round(coords[pid][0], 3),
            "y": round(coords[pid][1], 3),
            "community_id": int(partition[pid]),
            "in_degree": int(G_dir.in_degree(pid)),
            "out_degree": int(G_dir.out_degree(pid)),
            "pagerank": float(pagerank.get(pid, 0.0)),
            "in_giant_component": pid in giant_set,
            "computed_at": now,
        }
        for pid in domain_by_id
    ]
    for i in range(0, len(layout_rows), 1000):
        db.execute(pg_insert(PaperGraphLayout).values(layout_rows[i : i + 1000]))

    # Build top community distribution summary
    comm_members: dict[int, list[str]] = defaultdict(list)
    for pid, cid in partition.items():
        comm_members[cid].append(pid)

    comm_dist: list[dict[str, Any]] = []
    for cid in range(min(15, len(comm_members))):
        members = comm_members[cid]
        top_domain = Counter(domain_by_id[m] for m in members).most_common(1)[0][0]
        top_paper = max(members, key=lambda m: (G_dir.in_degree(m), citations_by_id[m]))
        comm_dist.append(
            {
                "community_id": cid,
                "size": len(members),
                "percentage": round((len(members) / max(1, node_count)) * 100.0, 2),
                "top_domain": top_domain,
                "top_paper_title": title_by_id.get(top_paper),
            }
        )

    stmt = pg_insert(GraphSummary).values(
        id="global",
        node_count=node_count,
        edge_count=edge_count,
        modularity=round(modularity, 4),
        avg_degree=round(avg_degree, 3),
        avg_clustering=round(avg_clustering, 4),
        homophily=round(homophily, 4),
        giant_component_size=giant_size,
        community_distribution=comm_dist,
        computed_at=now,
    )
    stmt = stmt.on_conflict_do_update(
        index_elements=["id"],
        set_={
            "node_count": stmt.excluded.node_count,
            "edge_count": stmt.excluded.edge_count,
            "modularity": stmt.excluded.modularity,
            "avg_degree": stmt.excluded.avg_degree,
            "avg_clustering": stmt.excluded.avg_clustering,
            "homophily": stmt.excluded.homophily,
            "giant_component_size": stmt.excluded.giant_component_size,
            "community_distribution": stmt.excluded.community_distribution,
            "computed_at": stmt.excluded.computed_at,
        },
    )
    db.execute(stmt)
    db.commit()

    summary = {
        "node_count": node_count,
        "edge_count": edge_count,
        "modularity": round(modularity, 4),
        "avg_degree": round(avg_degree, 3),
        "avg_clustering": round(avg_clustering, 4),
        "homophily": round(homophily, 4),
        "giant_component_size": giant_size,
        "communities_count": len(comm_members),
    }
    logger.info("Graph analytics complete: %s", summary)
    return summary


def main() -> None:
    db = SessionLocal()
    try:
        compute_and_store_graph_layout(db)
    finally:
        db.close()


if __name__ == "__main__":
    main()
