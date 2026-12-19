import logging
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_optional_user
from app.db.models import Bookmark, Paper, User, UserEvent
from app.db.session import get_db
from app.schemas.api import (
    BookmarkToggleResponse,
    DomainTopicsItem,
    PaperGenomeResponse,
    PaperSearchResponse,
    PaperSummary,
    RecommendationResponse,
    ResearchStation,
    ResearchStationsResponse,
    SimilarPapersResponse,
    TopicsCatalogResponse,
)
from app.services.genome_service import (
    enhance_paper_genome_with_llm,
    ensure_paper_genome,
    serialize_genome,
)
from app.services.paper_serializer import (
    get_bookmarked_paper_ids,
    serialize_paper,
    serialize_papers,
)
from app.services.search_service import (
    find_similar_papers,
    get_personalized_recommendations,
    get_research_stations,
    get_topics_catalog,
    search_papers_hybrid,
)

logger = logging.getLogger(__name__)
router = APIRouter()


def _record_event(
    db: Session,
    user: User | None,
    event_type: str,
    paper_id: str | None = None,
    metadata: dict | None = None,
) -> None:
    if not user:
        return
    try:
        db.add(
            UserEvent(
                user_id=user.id,
                event_type=event_type,
                paper_id=paper_id,
                metadata_json=metadata or {},
            )
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.debug("Non-fatal event logging failure: %s", exc)


# =============================================================================
# Static routes MUST come BEFORE /{paper_id} so FastAPI never shadows them!
# =============================================================================


@router.get("", response_model=PaperSearchResponse)
def search_papers_endpoint(
    query: str | None = Query(default=None, max_length=300),
    domain: list[str] | None = Query(default=None),
    tag: list[str] | None = Query(default=None),
    year_from: int | None = Query(default=None, ge=1950, le=2030),
    year_to: int | None = Query(default=None, ge=1950, le=2030),
    min_citations: int | None = Query(default=None, ge=0),
    sort_by: str = Query(default="relevance", pattern="^(relevance|date|citations)$"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> PaperSearchResponse:
    papers, total, scores, mode = search_papers_hybrid(
        db=db,
        query=query,
        domains=domain,
        tags=tag,
        year_from=year_from,
        year_to=year_to,
        min_citations=min_citations,
        sort_by=sort_by,
        limit=limit,
        offset=offset,
    )
    if current_user and query and query.strip():
        _record_event(
            db,
            current_user,
            "search",
            metadata={"query": query.strip(), "domains": domain or [], "result_count": total},
        )
    items = serialize_papers(
        db,
        papers,
        user_id=current_user.id if current_user else None,
        scores=scores,
    )
    return PaperSearchResponse(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
        search_mode="hybrid_semantic" if mode == "hybrid_semantic" else "metadata_filter",
    )


@router.get("/topics", response_model=TopicsCatalogResponse)
def list_topics_catalog(db: Session = Depends(get_db)) -> TopicsCatalogResponse:
    catalog = get_topics_catalog(db)
    return TopicsCatalogResponse(domains=[DomainTopicsItem(**item) for item in catalog])


@router.get("/trending", response_model=list[PaperSummary])
def get_trending_papers(
    domain: str | None = None,
    limit: int = Query(default=12, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> list[PaperSummary]:
    cutoff_year = datetime.now(UTC).year - 4
    stmt = select(Paper).where(Paper.year >= cutoff_year)
    if domain:
        stmt = stmt.where(Paper.primary_domain == domain)
    papers = list(db.scalars(stmt.order_by(desc(Paper.citations_count), desc(Paper.year)).limit(limit)).all())
    if len(papers) < limit:
        existing_ids = {p.id for p in papers}
        fb_stmt = select(Paper)
        if domain:
            fb_stmt = fb_stmt.where(Paper.primary_domain == domain)
        if existing_ids:
            fb_stmt = fb_stmt.where(Paper.id.notin_(existing_ids))
        papers.extend(
            db.scalars(
                fb_stmt.order_by(desc(Paper.citations_count)).limit(limit - len(papers))
            ).all()
        )
    return serialize_papers(db, papers, user_id=current_user.id if current_user else None)


@router.get("/recommend", response_model=RecommendationResponse)
def get_recommendations(
    limit: int = Query(default=12, ge=1, le=40),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RecommendationResponse:
    papers, scores, explanation, bookmark_count, matched_topics = get_personalized_recommendations(
        db=db,
        user=current_user,
        limit=limit,
    )
    items = serialize_papers(db, papers, user_id=current_user.id, scores=scores)
    return RecommendationResponse(
        papers=items,
        explanation=explanation,
        bookmark_signal_count=bookmark_count,
        matched_topics=matched_topics,
    )


@router.get("/stations", response_model=ResearchStationsResponse)
def get_user_stations(
    papers_per_station: int = Query(default=3, ge=1, le=10),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ResearchStationsResponse:
    raw_stations = get_research_stations(db, current_user, papers_per_station=papers_per_station)
    stations: list[ResearchStation] = []
    for st in raw_stations:
        serialized = serialize_papers(
            db, st["papers"], user_id=current_user.id, scores=st["scores"]
        )
        stations.append(
            ResearchStation(
                id=st["id"],
                domain=st["domain"],
                subtitle=st["subtitle"],
                total_papers=st["total_papers"],
                papers=serialized,
            )
        )
    return ResearchStationsResponse(stations=stations)


# =============================================================================
# Parameterized paper routes
# =============================================================================


@router.get("/{paper_id}", response_model=PaperSummary)
def get_paper_detail(
    paper_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> PaperSummary:
    paper = db.get(Paper, paper_id)
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paper not found.")

    if current_user:
        _record_event(
            db,
            current_user,
            "view",
            paper_id=paper.id,
            metadata={"domain": paper.primary_domain},
        )

    bookmarked = paper.id in get_bookmarked_paper_ids(
        db, current_user.id if current_user else None, [paper.id]
    )
    return serialize_paper(paper, is_bookmarked=bookmarked)


@router.get("/{paper_id}/similar", response_model=SimilarPapersResponse)
def get_similar_papers_endpoint(
    paper_id: str,
    limit: int = Query(default=6, ge=1, le=25),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> SimilarPapersResponse:
    paper = db.get(Paper, paper_id)
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paper not found.")

    similar, scores = find_similar_papers(db, paper_id, limit=limit)
    items = serialize_papers(
        db,
        similar,
        user_id=current_user.id if current_user else None,
        scores=scores,
    )
    return SimilarPapersResponse(paper_id=paper_id, papers=items)


@router.post("/{paper_id}/bookmark", response_model=BookmarkToggleResponse)
def toggle_bookmark(
    paper_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> BookmarkToggleResponse:
    paper = db.get(Paper, paper_id)
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paper not found.")

    existing = db.scalar(
        select(Bookmark).where(
            Bookmark.user_id == current_user.id,
            Bookmark.paper_id == paper_id,
        )
    )
    if existing:
        db.delete(existing)
        db.commit()
        return BookmarkToggleResponse(paper_id=paper_id, is_bookmarked=False)

    db.add(Bookmark(user_id=current_user.id, paper_id=paper_id))
    db.commit()
    _record_event(
        db,
        current_user,
        "bookmark",
        paper_id=paper.id,
        metadata={"domain": paper.primary_domain},
    )
    return BookmarkToggleResponse(paper_id=paper_id, is_bookmarked=True)


@router.post("/{paper_id}/events/pdf-open")
def record_pdf_open(
    paper_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    paper = db.get(Paper, paper_id)
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paper not found.")
    target_url = paper.pdf_url or paper.landing_url or (f"https://doi.org/{paper.doi}" if paper.doi else None)
    if not target_url:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No open-access PDF or publisher landing URL is available for this paper.",
        )
    _record_event(
        db,
        current_user,
        "pdf_open",
        paper_id=paper.id,
        metadata={"domain": paper.primary_domain},
    )
    return {"paper_id": paper.id, "url": target_url, "is_pdf": bool(paper.pdf_url)}


@router.get("/{paper_id}/genome", response_model=PaperGenomeResponse)
def get_paper_genome(
    paper_id: str,
    db: Session = Depends(get_db),
) -> PaperGenomeResponse:
    paper = db.get(Paper, paper_id)
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paper not found.")
    genome = ensure_paper_genome(db, paper)
    return serialize_genome(genome)


@router.post("/{paper_id}/genome/enhance", response_model=PaperGenomeResponse)
def enhance_paper_genome(
    paper_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PaperGenomeResponse:
    paper = db.get(Paper, paper_id)
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paper not found.")
    try:
        genome = enhance_paper_genome_with_llm(db, paper)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        logger.warning("LLM genome synthesis failed for %s: %s", paper_id, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"LLM provider request failed: {exc}",
        ) from exc
    return serialize_genome(genome)
