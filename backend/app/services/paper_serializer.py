import uuid
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import Bookmark, Paper
from app.schemas.api import PaperSummary


def get_bookmarked_paper_ids(
    db: Session, user_id: uuid.UUID | None, paper_ids: Iterable[str]
) -> set[str]:
    if not user_id:
        return set()
    ids = list(paper_ids)
    if not ids:
        return set()
    rows = db.scalars(
        select(Bookmark.paper_id).where(
            Bookmark.user_id == user_id,
            Bookmark.paper_id.in_(ids),
        )
    ).all()
    return set(rows)


def serialize_paper(
    paper: Paper,
    is_bookmarked: bool = False,
    relevance_score: float | None = None,
) -> PaperSummary:
    return PaperSummary(
        id=paper.id,
        title=paper.title,
        abstract=paper.abstract or "",
        year=paper.year,
        publication_date=paper.publication_date,
        citations=paper.citations_count,
        primary_domain=paper.primary_domain,
        authors=list(paper.authors_display or []),
        topics=list(paper.topics or []),
        venue=paper.venue,
        doi=paper.doi,
        landing_url=paper.landing_url,
        pdf_url=paper.pdf_url,
        is_bookmarked=is_bookmarked,
        relevance_score=round(relevance_score, 4) if relevance_score is not None else None,
    )


def serialize_papers(
    db: Session,
    papers: list[Paper],
    user_id: uuid.UUID | None = None,
    scores: dict[str, float] | None = None,
) -> list[PaperSummary]:
    bookmarked = get_bookmarked_paper_ids(db, user_id, (p.id for p in papers))
    return [
        serialize_paper(
            paper,
            is_bookmarked=paper.id in bookmarked,
            relevance_score=scores.get(paper.id) if scores else None,
        )
        for paper in papers
    ]
