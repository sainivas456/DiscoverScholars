from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import CANONICAL_DOMAINS, get_settings
from app.core.deps import (
    REFRESH_COOKIE_NAME,
    clear_refresh_cookie,
    get_current_user,
    serialize_user,
    set_refresh_cookie,
)
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    validate_password_strength,
    verify_password,
)
from app.db.models import RefreshToken, User
from app.db.session import get_db
from app.schemas.api import (
    AuthTokenResponse,
    OnboardingUpdateRequest,
    UserLoginRequest,
    UserResponse,
    UserSignupRequest,
)
from app.services.notification_service import seed_station_notifications_for_user

router = APIRouter()


def _issue_session(user: User, response: Response, db: Session) -> AuthTokenResponse:
    settings = get_settings()
    raw_refresh, token_hash = generate_refresh_token()
    expires_at = datetime.now(UTC) + timedelta(days=settings.refresh_token_expire_days)

    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=expires_at,
            revoked=False,
        )
    )
    user.last_login = datetime.now(UTC)
    db.commit()
    db.refresh(user)

    set_refresh_cookie(response, raw_refresh)
    access_token = create_access_token(str(user.id))
    return AuthTokenResponse(
        access_token=access_token,
        expires_in=settings.access_token_expire_minutes * 60,
        user=serialize_user(user, db),
    )


@router.post("/signup", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def signup(
    payload: UserSignupRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    email_norm = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == email_norm))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    pw_check = validate_password_strength(payload.password)
    if not pw_check.valid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "message": "Password does not meet security requirements.",
                "errors": pw_check.errors,
            },
        )

    user = User(
        name=payload.name.strip(),
        email=email_norm,
        hashed_password=hash_password(payload.password),
        user_type=payload.user_type,
        title=payload.title.strip() if payload.title else None,
        institution=payload.institution.strip() if payload.institution else None,
        stations=[],
        focus_tags=[],
        researcher_stats=(
            {"citations": 0, "papers": 0, "h_index": 0}
            if payload.user_type == "researcher"
            else None
        ),
        has_completed_onboarding=False,
        has_selected_topics=False,
        is_active=True,
    )
    db.add(user)
    db.flush()
    return _issue_session(user, response, db)


@router.post("/login", response_model=AuthTokenResponse)
def login(
    payload: UserLoginRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    email_norm = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email_norm))
    if (
        not user
        or not user.hashed_password
        or not verify_password(payload.password, user.hashed_password)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated.",
        )
    return _issue_session(user, response, db)


@router.post("/refresh", response_model=AuthTokenResponse)
def refresh_session(
    response: Response,
    refresh_cookie: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    if not refresh_cookie:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token missing.",
        )

    token_hash = hash_refresh_token(refresh_cookie)
    stored = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    now = datetime.now(UTC)

    if not stored or stored.revoked or stored.expires_at <= now:
        clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token expired or revoked.",
        )

    user = db.get(User, stored.user_id)
    if not user or not user.is_active:
        clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or inactive.",
        )

    # Rotate refresh token
    stored.revoked = True
    return _issue_session(user, response, db)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    response: Response,
    refresh_cookie: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
    db: Session = Depends(get_db),
) -> None:
    if refresh_cookie:
        token_hash = hash_refresh_token(refresh_cookie)
        stored = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
        if stored and not stored.revoked:
            stored.revoked = True
            db.commit()
    clear_refresh_cookie(response)


@router.get("/me", response_model=UserResponse)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    return serialize_user(current_user, db)


@router.post("/onboarding", response_model=UserResponse)
def update_onboarding(
    payload: OnboardingUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    if payload.stations is not None:
        valid_stations = [s for s in payload.stations if s in CANONICAL_DOMAINS]
        if payload.has_completed_onboarding and len(valid_stations) < 2:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please select at least 2 valid research stations.",
            )
        current_user.stations = list(dict.fromkeys(valid_stations))

    if payload.focus_tags is not None:
        cleaned_tags = [t.strip() for t in payload.focus_tags if t and t.strip()]
        current_user.focus_tags = list(dict.fromkeys(cleaned_tags))[:20]

    current_user.has_completed_onboarding = payload.has_completed_onboarding
    current_user.has_selected_topics = payload.has_selected_topics
    db.commit()
    db.refresh(current_user)

    if current_user.has_selected_topics and current_user.stations:
        seed_station_notifications_for_user(db, current_user)

    return serialize_user(current_user, db)
