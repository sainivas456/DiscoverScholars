import os

# Point tests at dedicated PostgreSQL + pgvector test database before importing app modules
os.environ["ENVIRONMENT"] = "test"
os.environ["DATABASE_URL"] = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://localhost:5432/discoverscholars_test",
)
os.environ["JWT_SECRET_KEY"] = "test-suite-secret-key-at-least-32-bytes-long-1234"
os.environ["LLM_PROVIDER"] = "none"

from collections.abc import Generator

import pytest
from app.db.session import SessionLocal, engine
from app.main import app
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session


@pytest.fixture(autouse=True)
def clean_database() -> Generator[None, None, None]:
    """Reset all application tables cleanly between tests."""
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                TRUNCATE TABLE
                    sync_jobs,
                    notifications,
                    user_events,
                    bookmarks,
                    paper_genomes,
                    graph_summaries,
                    paper_graph_layout,
                    coauthorship_edges,
                    citation_edges,
                    paper_authors,
                    authors,
                    papers,
                    refresh_tokens,
                    users
                RESTART IDENTITY CASCADE
                """
            )
        )
    yield


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture()
def client() -> Generator[TestClient, None, None]:
    with TestClient(app) as test_client:
        yield test_client
