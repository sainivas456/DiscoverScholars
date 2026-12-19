from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import desc, or_, select
from sqlalchemy.orm import Session

from app.db.models import (
    Author,
    CitationEdge,
    CoauthorshipEdge,
    GraphSummary,
    Paper,
    PaperAuthor,
    PaperGraphLayout,
)
from app.db.session import get_db
from app.schemas.api import (
    CommunityStat,
    EgoGraphLink,
    EgoGraphNode,
    EgoGraphResponse,
    GraphLandscapeResponse,
    GraphMetrics,
    LandscapeEdge,
    LandscapeNode,
)

router = APIRouter()


@router.get("/landscape", response_model=GraphLandscapeResponse)
def get_citation_landscape(
    min_degree: int = Query(default=0, ge=0),
    min_citations: int = Query(default=0, ge=0),
    giant_component_only: bool = Query(default=False),
    domain: str | None = None,
    community_id: int | None = None,
    max_nodes: int = Query(default=2500, ge=50, le=12000),
    db: Session = Depends(get_db),
) -> GraphLandscapeResponse:
    """Serve real ForceAtlas2 + Louvain global citation network for WebGL Sigma.js rendering."""
    stmt = (
        select(PaperGraphLayout, Paper)
        .join(Paper, Paper.id == PaperGraphLayout.paper_id)
        .where(
            (PaperGraphLayout.in_degree + PaperGraphLayout.out_degree) >= min_degree,
            Paper.citations_count >= min_citations,
        )
    )
    if giant_component_only:
        stmt = stmt.where(PaperGraphLayout.in_giant_component.is_(True))
    if domain:
        stmt = stmt.where(Paper.primary_domain == domain)
    if community_id is not None:
        stmt = stmt.where(PaperGraphLayout.community_id == community_id)

    stmt = stmt.order_by(
        desc(PaperGraphLayout.in_degree + PaperGraphLayout.out_degree),
        desc(Paper.citations_count),
    ).limit(max_nodes)

    rows = db.execute(stmt).all()
    nodes: list[LandscapeNode] = []
    node_ids: set[str] = set()
    for layout, paper in rows:
        node_ids.add(paper.id)
        nodes.append(
            LandscapeNode(
                id=paper.id,
                title=paper.title,
                year=paper.year,
                citations=paper.citations_count,
                domain=paper.primary_domain,
                x=layout.x,
                y=layout.y,
                community_id=layout.community_id,
                in_degree=layout.in_degree,
                out_degree=layout.out_degree,
                pagerank=round(layout.pagerank, 6),
                in_giant_component=layout.in_giant_component,
            )
        )

    edges: list[LandscapeEdge] = []
    if node_ids:
        edge_rows = db.execute(
            select(CitationEdge.source_paper_id, CitationEdge.target_paper_id).where(
                CitationEdge.source_paper_id.in_(node_ids),
                CitationEdge.target_paper_id.in_(node_ids),
            )
        ).all()
        edges = [LandscapeEdge(source=s, target=t) for s, t in edge_rows]

    summary = db.get(GraphSummary, "global")
    top_hubs = sorted(
        nodes, key=lambda n: (n.in_degree + n.out_degree, n.citations), reverse=True
    )[:8]

    if summary:
        communities = [CommunityStat(**c) for c in (summary.community_distribution or [])]
        metrics = GraphMetrics(
            node_count=summary.node_count,
            edge_count=summary.edge_count,
            modularity=summary.modularity,
            avg_degree=summary.avg_degree,
            avg_clustering=summary.avg_clustering,
            homophily=summary.homophily,
            giant_component_size=summary.giant_component_size,
            communities=communities,
            top_hubs=top_hubs,
        )
    else:
        metrics = GraphMetrics(
            node_count=len(nodes),
            edge_count=len(edges),
            modularity=0.0,
            avg_degree=round((2.0 * len(edges)) / max(1, len(nodes)), 3),
            avg_clustering=0.0,
            homophily=0.0,
            giant_component_size=len(nodes),
            communities=[],
            top_hubs=top_hubs,
        )

    return GraphLandscapeResponse(nodes=nodes, edges=edges, metrics=metrics)


@router.get("/paper/{paper_id}/citations", response_model=EgoGraphResponse)
def get_paper_citation_ego_network(
    paper_id: str,
    depth: int = Query(default=1, ge=1, le=2),
    max_nodes: int = Query(default=60, ge=5, le=120),
    db: Session = Depends(get_db),
) -> EgoGraphResponse:
    """Return 1-2 hop directed citation ego-network around a paper from real citation_edges."""
    center = db.get(Paper, paper_id)
    if not center:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paper not found.")

    frontier = {paper_id}
    visited = {paper_id}
    collected_edges: set[tuple[str, str]] = set()
    hop1_cited: set[str] = set()
    hop1_citing: set[str] = set()

    for hop in range(depth):
        if not frontier or len(visited) >= max_nodes:
            break
        edge_rows = db.execute(
            select(CitationEdge.source_paper_id, CitationEdge.target_paper_id)
            .where(
                or_(
                    CitationEdge.source_paper_id.in_(frontier),
                    CitationEdge.target_paper_id.in_(frontier),
                )
            )
            .limit(max_nodes * 4)
        ).all()

        next_frontier: set[str] = set()
        for src, dst in edge_rows:
            if hop == 0:
                if src == paper_id:
                    hop1_cited.add(dst)
                elif dst == paper_id:
                    hop1_citing.add(src)

            if len(visited) < max_nodes or (src in visited and dst in visited):
                if src not in visited and len(visited) < max_nodes:
                    visited.add(src)
                    next_frontier.add(src)
                if dst not in visited and len(visited) < max_nodes:
                    visited.add(dst)
                    next_frontier.add(dst)
                if src in visited and dst in visited:
                    collected_edges.add((src, dst))

        frontier = next_frontier

    papers_by_id = {
        p.id: p for p in db.scalars(select(Paper).where(Paper.id.in_(visited))).all()
    }
    layouts_by_id = {
        lay.paper_id: lay
        for lay in db.scalars(
            select(PaperGraphLayout).where(PaperGraphLayout.paper_id.in_(visited))
        ).all()
    }

    nodes: list[EgoGraphNode] = []
    for pid, p in papers_by_id.items():
        lay = layouts_by_id.get(pid)
        if pid == paper_id:
            ntype = "center"
        elif pid in hop1_cited:
            ntype = "cited"
        else:
            ntype = "citing"
        size = 20.0 if pid == paper_id else max(7.0, min(17.0, 6.0 + (p.citations_count**0.25)))
        nodes.append(
            EgoGraphNode(
                id=pid,
                label=p.title,
                type=ntype,  # type: ignore[arg-type]
                size=round(size, 2),
                community_id=lay.community_id if lay else None,
                domain=p.primary_domain,
                year=p.year,
                citations=p.citations_count,
            )
        )

    links = [
        EgoGraphLink(source=src, target=dst, type="cites", weight=1.0)
        for src, dst in collected_edges
        if src in papers_by_id and dst in papers_by_id
    ]

    center_layout = layouts_by_id.get(paper_id)
    same_domain_neighbors = sum(
        1 for pid, p in papers_by_id.items() if pid != paper_id and p.primary_domain == center.primary_domain
    )
    neighbor_count = max(0, len(papers_by_id) - 1)

    return EgoGraphResponse(
        center_id=paper_id,
        nodes=nodes,
        links=links,
        stats={
            "nodes": len(nodes),
            "edges": len(links),
            "cited_in_corpus": len(hop1_cited),
            "citing_in_corpus": len(hop1_citing),
            "community_id": center_layout.community_id if center_layout else -1,
            "pagerank": round(center_layout.pagerank, 6) if center_layout else 0.0,
            "ego_homophily": round(same_domain_neighbors / neighbor_count, 2) if neighbor_count else 0.0,
        },
    )


@router.get("/paper/{paper_id}/coauthors", response_model=EgoGraphResponse)
def get_paper_coauthorship_network(
    paper_id: str,
    max_nodes: int = Query(default=45, ge=5, le=100),
    db: Session = Depends(get_db),
) -> EgoGraphResponse:
    """Return real co-authorship collaboration network for the authors of a paper."""
    paper = db.get(Paper, paper_id)
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paper not found.")

    paper_author_ids = list(
        db.scalars(
            select(PaperAuthor.author_id)
            .where(PaperAuthor.paper_id == paper_id)
            .order_by(PaperAuthor.author_position)
        ).all()
    )
    if not paper_author_ids:
        return EgoGraphResponse(
            center_id=paper_id,
            nodes=[],
            links=[],
            stats={"authors": 0, "collaborators": 0, "edges": 0},
        )

    primary_set = set(paper_author_ids)
    edge_rows = db.execute(
        select(
            CoauthorshipEdge.author_a_id,
            CoauthorshipEdge.author_b_id,
            CoauthorshipEdge.weight,
        )
        .where(
            or_(
                CoauthorshipEdge.author_a_id.in_(primary_set),
                CoauthorshipEdge.author_b_id.in_(primary_set),
            )
        )
        .order_by(desc(CoauthorshipEdge.weight))
        .limit(max_nodes * 3)
    ).all()

    included_authors = set(primary_set)
    filtered_edges: list[tuple[str, str, int]] = []
    for a, b, w in edge_rows:
        if a not in included_authors and len(included_authors) < max_nodes:
            included_authors.add(a)
        if b not in included_authors and len(included_authors) < max_nodes:
            included_authors.add(b)
        if a in included_authors and b in included_authors:
            filtered_edges.append((a, b, int(w)))

    authors_by_id = {
        a.id: a for a in db.scalars(select(Author).where(Author.id.in_(included_authors))).all()
    }

    degree_map: dict[str, int] = {}
    for a, b, w in filtered_edges:
        degree_map[a] = degree_map.get(a, 0) + w
        degree_map[b] = degree_map.get(b, 0) + w

    nodes = [
        EgoGraphNode(
            id=aid,
            label=author.name,
            type="author" if aid in primary_set else "coauthor",
            size=round(16.0 if aid in primary_set else min(13.0, 7.0 + degree_map.get(aid, 1) * 0.8), 2),
            institution=author.institution,
            citations=author.citations_count or None,
        )
        for aid, author in authors_by_id.items()
    ]
    links = [
        EgoGraphLink(source=a, target=b, type="coauthored", weight=float(w))
        for a, b, w in filtered_edges
        if a in authors_by_id and b in authors_by_id
    ]

    return EgoGraphResponse(
        center_id=paper_author_ids[0],
        nodes=nodes,
        links=links,
        stats={
            "authors": len(primary_set),
            "collaborators": max(0, len(authors_by_id) - len(primary_set)),
            "edges": len(links),
        },
    )
