import hashlib
import re
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from pwdlib import PasswordHash

from app.core.config import get_settings

password_hasher = PasswordHash.recommended()

PASSWORD_MIN_LENGTH = 8
UPPERCASE_RE = re.compile(r"[A-Z]")
LOWERCASE_RE = re.compile(r"[a-z]")
DIGIT_RE = re.compile(r"[0-9]")
SPECIAL_RE = re.compile(r'[!@#$%^&*(),.?":{}|<>\-_+=~`\[\]\\;/\']')


@dataclass(frozen=True)
class PasswordValidationResult:
    valid: bool
    min_length: bool
    has_uppercase: bool
    has_lowercase: bool
    has_number: bool
    has_special: bool
    errors: list[str]


def validate_password_strength(password: str) -> PasswordValidationResult:
    min_length = len(password) >= PASSWORD_MIN_LENGTH
    has_uppercase = bool(UPPERCASE_RE.search(password))
    has_lowercase = bool(LOWERCASE_RE.search(password))
    has_number = bool(DIGIT_RE.search(password))
    has_special = bool(SPECIAL_RE.search(password))

    errors: list[str] = []
    if not min_length:
        errors.append(f"Password must be at least {PASSWORD_MIN_LENGTH} characters long")
    if not has_uppercase:
        errors.append("Password must contain at least one uppercase letter")
    if not has_lowercase:
        errors.append("Password must contain at least one lowercase letter")
    if not has_number:
        errors.append("Password must contain at least one number")
    if not has_special:
        errors.append("Password must contain at least one special character")

    return PasswordValidationResult(
        valid=not errors,
        min_length=min_length,
        has_uppercase=has_uppercase,
        has_lowercase=has_lowercase,
        has_number=has_number,
        has_special=has_special,
        errors=errors,
    )


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return password_hasher.verify(plain_password, hashed_password)
    except Exception:
        return False


def create_access_token(user_id: str, extra_claims: dict[str, Any] | None = None) -> str:
    settings = get_settings()
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": user_id,
        "type": "access",
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_expire_minutes),
    }
    if extra_claims:
        payload.update(extra_claims)
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    payload = jwt.decode(
        token,
        settings.jwt_secret_key,
        algorithms=[settings.jwt_algorithm],
    )
    if payload.get("type") != "access" or not payload.get("sub"):
        raise jwt.InvalidTokenError("Invalid access token payload")
    return payload


def generate_refresh_token() -> tuple[str, str]:
    """Return (raw_token, sha256_hash) pair."""
    raw = secrets.token_urlsafe(48)
    return raw, hash_refresh_token(raw)


def hash_refresh_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
