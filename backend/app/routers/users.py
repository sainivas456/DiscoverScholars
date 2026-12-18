import logging

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import CANONICAL_DOMAINS
from app.core.deps import get_current_user, serialize_user
from app.db.models import Author, Bookmark, Paper, PaperAuthor, User
from app.db.session import get_db
from app.schemas.api import (
    OpenAlexAuthorCandidate,
    OpenAlexAuthorLinkRequest,
    PaperSummary,
    UserResponse,
    UserUpdateRequest,
)
from app.services.openalex_client import (
    fetch_openalex_author_profile,
    fetch_openalex_author_works,
    search_openalex_authors,
)
from app.services.paper_serializer import serialize_papers

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/me", response_model=UserResponse)
def get_my_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    return serialize_user(current_user, db)


@router.put("/me", response_model=UserResponse)
def update_my_profile(
    payload: UserUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    if payload.name is not None:
        current_user.name = payload.name.strip()
    if payload.title is not None:
        current_user.title = payload.title.strip() or None
    if payload.institution is not None:
        current_user.institution = payload.institution.strip() or None
    if payload.stations is not None:
        valid = [s for s in payload.stations if s in CANONICAL_DOMAINS]
        if valid:
            current_user.stations = list(dict.fromkeys(valid))
    if payload.focus_tags is not None:
        cleaned = [t.strip() for t in payload.focus_tags if t and t.strip()]
        current_user.focus_tags = list(dict.fromkeys(cleaned))[:25]

    db.commit()
    db.refresh(current_user)
    return serialize_user(current_user, db)


@router.get("/me/bookmarks", response_model=list[PaperSummary])
def get_my_bookmarks(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[PaperSummary]:
    papers = list(
        db.scalars(
            select(Paper)
            .join(Bookmark, Bookmark.paper_id == Paper.id)
            .where(Bookmark.user_id == current_user.id)
            .order_by(desc(Bookmark.created_at))
        ).all()
    )
    return serialize_papers(db, papers, user_id=current_user.id)


@router.get("/me/papers", response_model=list[PaperSummary])
def get_my_authored_papers(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[PaperSummary]:
    if not current_user.openalex_author_id:
        return []
    papers = list(
        db.scalars(
            select(Paper)
            .join(PaperAuthor, PaperAuthor.paper_id == Paper.id)
            .where(PaperAuthor.author_id == current_user.openalex_author_id)
            .order_by(desc(Paper.citations_count), desc(Paper.year))
        ).all()
    )
    return serialize_papers(db, papers, user_id=current_user.id)


@router.get("/me/openalex-author/search", response_model=list[OpenAlexAuthorCandidate])
def search_author_candidates(
    q: str = Query(min_length=2, max_length=120),
    current_user: User = Depends(get_current_user),
) -> list[OpenAlexAuthorCandidate]:
    try:
        candidates = search_openalex_authors(q, limit=8)
    except Exception as exc:
        logger.warning("OpenAlex author search failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach OpenAlex author search right now.",
        ) from exc
    return [OpenAlexAuthorCandidate(**item) for item in candidates]


@router.post("/me/openalex-author/link", response_model=UserResponse)
def link_openalex_author(
    payload: OpenAlexAuthorLinkRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    try:
        profile = fetch_openalex_author_profile(payload.openalex_author_id)
    except Exception as exc:
        logger.warning("OpenAlex author lookup failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to fetch OpenAlex author profile.",
        ) from exc

    author_id = profile["id"]
    conflict = db.scalar(
        select(User).where(User.openalex_author_id == author_id, User.id != current_user.id)
    )
    if conflict:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This OpenAlex author profile is already linked to another account.",
        )

    # Upsert Author row
    author = db.get(Author, author_id)
    if not author:
        author = Author(
            id=author_id,
            name=profile["name"],
            institution=profile["institution"],
            works_count=profile["works_count"],
            citations_count=profile["citations_count"],
            h_index=profile["h_index"],
        )
        db.add(author)
    else:
        author.name = profile["name"]
        author.institution = profile["institution"] or author.institution
        author.works_count = profile["works_count"]
        author.citations_count = profile["citations_count"]
        author.h_index = profile["h_index"]

    current_user.openalex_author_id = author_id
    if not current_user.institution and profile["institution"]:
        current_user.institution = profile["institution"]
    current_user.researcher_stats = {
        "citations": profile["citations_count"],
        "papers": profile["works_count"],
        "h_index": profile["h_index"],
    }
    db.commit()

    # Best-effort sync of author's top works into Postgres so Profile Publications shows real papers
    try:
        from app.services.ingest_service import upsert_parsed_works

        works = fetch_openalex_author_works(author_id, limit=12)
        if works:
            upsert_parsed_works(db, works, compute_embeddings=True, compute_genomes=True)
    except Exception as exc:
        logger.warning("Failed to ingest linked author's works: %s", exc)

    db.refresh(current_user)
    return serialize_user(current_user, db)
