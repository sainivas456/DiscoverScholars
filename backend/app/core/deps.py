import uuid

import jwt
from fastapi import Depends, HTTPException, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import decode_access_token
from app.db.models import Bookmark, User
from app.db.session import get_db
from app.schemas.api import ResearcherStats, UserResponse

REFRESH_COOKIE_NAME = "ds_refresh_token"
bearer_scheme = HTTPBearer(auto_error=False)


def set_refresh_cookie(response: Response, raw_token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.refresh_token_expire_days * 24 * 60 * 60,
        path="/api/v1/auth",
    )


def clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(key=REFRESH_COOKIE_NAME, path="/api/v1/auth")


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    if not credentials or not credentials.credentials:
        return None
    try:
        payload = decode_access_token(credentials.credentials)
        user_uuid = uuid.UUID(str(payload["sub"]))
    except (jwt.PyJWTError, ValueError):
        return None

    user = db.get(User, user_uuid)
    if not user or not user.is_active:
        return None
    return user


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired authentication credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if not credentials or not credentials.credentials:
        raise credentials_exception

    try:
        payload = decode_access_token(credentials.credentials)
        user_uuid = uuid.UUID(str(payload["sub"]))
    except (jwt.PyJWTError, ValueError) as exc:
        raise credentials_exception from exc

    user = db.get(User, user_uuid)
    if not user or not user.is_active:
        raise credentials_exception
    return user


def serialize_user(user: User, db: Session) -> UserResponse:
    saved_count = int(
        db.scalar(select(func.count(Bookmark.id)).where(Bookmark.user_id == user.id)) or 0
    )
    stats_obj = None
    if user.researcher_stats:
        stats_obj = ResearcherStats(
            citations=int(user.researcher_stats.get("citations", 0)),
            papers=int(user.researcher_stats.get("papers", 0)),
            h_index=int(
                user.researcher_stats.get("h_index", user.researcher_stats.get("hIndex", 0))
            ),
        )
    elif user.user_type == "researcher":
        stats_obj = ResearcherStats()

    return UserResponse(
        id=str(user.id),
        name=user.name,
        email=user.email,
        user_type="researcher" if user.user_type == "researcher" else "general",
        title=user.title,
        institution=user.institution,
        openalex_author_id=user.openalex_author_id,
        stations=list(user.stations or []),
        focus_tags=list(user.focus_tags or []),
        researcher_stats=stats_obj,
        has_completed_onboarding=bool(user.has_completed_onboarding),
        has_selected_topics=bool(user.has_selected_topics),
        join_date=user.created_at.date(),
        saved_papers_count=saved_count,
    )
