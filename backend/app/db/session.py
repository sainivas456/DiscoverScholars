import time
from collections.abc import Generator
from typing import Any

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings

settings = get_settings()


class Base(DeclarativeBase):
    pass


engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_recycle=3600,
    pool_size=10,
    max_overflow=20,
)

SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_health() -> dict[str, Any]:
    start = time.perf_counter()
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            ext_row = conn.execute(
                text("SELECT extversion FROM pg_extension WHERE extname = 'vector'")
            ).fetchone()
            pgvector_version = ext_row[0] if ext_row else None
            papers_count = 0
            try:
                papers_count = int(conn.execute(text("SELECT COUNT(*) FROM papers")).scalar() or 0)
            except Exception:
                papers_count = 0

        elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
        return {
            "status": "healthy" if pgvector_version else "degraded",
            "connection_time_ms": elapsed_ms,
            "pgvector_version": pgvector_version,
            "papers_count": papers_count,
        }
    except Exception as exc:
        return {
            "status": "unhealthy",
            "error": str(exc),
        }
