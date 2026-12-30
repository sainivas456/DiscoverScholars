from typing import Any

import httpx
import numpy as np
import pytest
from app.core.config import CANONICAL_DOMAINS
from app.db.models import CitationEdge, Paper, PaperGenome
from app.services import genome_service, openalex_client
from app.services.embedding_service import set_custom_embedder
from fastapi.testclient import TestClient
from ml.pipeline import DOMAIN_SEARCH_QUERIES, resolve_target_domains, run_seed_pipeline
from sqlalchemy import func, select
from sqlalchemy.orm import Session


def _fake_openalex_work(idx: int, refs: list[str] | None = None, doi: str | None = None) -> dict[str, Any]:
    return {
        "id": f"https://openalex.org/W{100000 + idx}",
        "display_name": f"Synthetic Research Paper {idx} on Autonomous Systems",
        "abstract_inverted_index": {
            "This": [0],
            "paper": [1],
            "presents": [2],
            "a": [3],
            "comprehensive": [4],
            "study": [5],
            "of": [6],
            "algorithmic": [7],
            "methods": [8],
            "and": [9],
            "experimental": [10],
            "benchmarks": [11],
            f"study{idx}.": [12],
        },
        "publication_year": 2024,
        "publication_date": "2024-06-15",
        "cited_by_count": 50 + (idx % 200),
        "authorships": [
            {
                "author": {"id": f"https://openalex.org/A{idx}", "display_name": f"Author {idx}"},
                "institutions": [{"display_name": "Test University"}],
            }
        ],
        "topics": [{"display_name": "Robotics"}],
        "concepts": [],
        "keywords": [],
        "primary_location": {
            "source": {"display_name": "ICRA"},
            "landing_page_url": f"https://example.edu/paper/{idx}",
            "pdf_url": None,
        },
        "open_access": {"oa_url": None},
        "doi": doi if doi is not None else f"https://doi.org/10.1000/test.{idx}",
        "referenced_works": refs or [],
    }


def test_domain_search_queries_matches_canonical_domains():
    expected_new_8 = [
        "Robotics and Autonomous Systems",
        "Cybersecurity and Privacy",
        "Data Science and Databases",
        "Human-Computer Interaction",
        "Software Engineering",
        "Materials and Computational Physics",
        "Medicine and Health Informatics",
        "Mathematics and Statistics",
    ]
    assert len(CANONICAL_DOMAINS) == 16
    assert CANONICAL_DOMAINS[8:] == expected_new_8
    assert set(DOMAIN_SEARCH_QUERIES) == set(CANONICAL_DOMAINS)
    for domain, queries in DOMAIN_SEARCH_QUERIES.items():
        assert len(queries) == 2, f"{domain} should have 2 seed queries"
        assert queries[0][1] == "cited_by_count:desc"
        assert queries[1][1] == "publication_date:desc"


def test_resolve_target_domains_validation():
    assert resolve_target_domains(None) == CANONICAL_DOMAINS
    subset = resolve_target_domains("Robotics and Autonomous Systems, Software Engineering")
    assert subset == ["Robotics and Autonomous Systems", "Software Engineering"]
    with pytest.raises(ValueError, match="Unknown domain"):
        resolve_target_domains("Astrology")


def test_fetch_openalex_works_cursor_pagination_over_2000_and_exact_limit(monkeypatch):
    """Prove cursor pagination collects >2,000 works across cursor pages and stops strictly at limit."""
    calls: list[dict[str, Any]] = []
    page_size = 200
    total_available = 3000

    def fake_get_json(_client, _url: str, params: dict[str, Any]) -> dict[str, Any]:
        calls.append(dict(params))
        cursor = params.get("cursor")
        assert cursor is not None, "Expected cursor param"
        assert "page" not in params, "Should not mix page and cursor params"

        page_idx = 0 if cursor == "*" else int(cursor.removeprefix("cursor_page_"))
        start = page_idx * page_size
        end = min(start + page_size, total_available)
        items = [_fake_openalex_work(i) for i in range(start, end)]
        next_cursor = f"cursor_page_{page_idx + 1}" if end < total_available else None
        return {"meta": {"count": total_available, "next_cursor": next_cursor}, "results": items}

    monkeypatch.setattr(openalex_client, "_get_json", fake_get_json)
    monkeypatch.setattr(openalex_client.time, "sleep", lambda _s: None)

    results = openalex_client.fetch_openalex_works(
        query="robotics",
        domain="Robotics and Autonomous Systems",
        limit=2500,
        sort="cited_by_count:desc",
        require_abstract=True,
    )

    assert len(results) == 2500
    # 13 cursor pages (12 * 200 + 100 = 2500), never fetching pages 14-15
    assert len(calls) == 13
    assert calls[0]["cursor"] == "*"
    assert calls[1]["cursor"] == "cursor_page_1"
    assert calls[12]["cursor"] == "cursor_page_12"
    assert len({r["id"] for r in results}) == 2500


def test_fetch_openalex_works_keyless_401_fallback_over_2000(monkeypatch):
    """Prove 401 on cursor page 2 falls back seamlessly to keyless page=2..50 up to exact limit."""
    calls: list[dict[str, Any]] = []
    page_size = 200

    def fake_get_json(_client, url: str, params: dict[str, Any]) -> dict[str, Any]:
        calls.append(dict(params))
        if "cursor" in params:
            if params["cursor"] == "*":
                items = [_fake_openalex_work(i) for i in range(0, page_size)]
                return {"meta": {"count": 5000, "next_cursor": "cursor_2"}, "results": items}
            req = httpx.Request("GET", url)
            resp = httpx.Response(401, request=req, json={"error": "API key required for cursor paging"})
            raise httpx.HTTPStatusError("401 Unauthorized", request=req, response=resp)

        page = int(params["page"])
        start = (page - 1) * page_size
        items = [_fake_openalex_work(i) for i in range(start, start + page_size)]
        return {"meta": {"count": 5000}, "results": items}

    monkeypatch.setattr(openalex_client, "_get_json", fake_get_json)
    monkeypatch.setattr(openalex_client.time, "sleep", lambda _s: None)

    results = openalex_client.fetch_openalex_works(
        query="cybersecurity",
        domain="Cybersecurity and Privacy",
        limit=2350,
        require_abstract=True,
    )

    assert len(results) == 2350
    assert calls[0]["cursor"] == "*"
    assert calls[1]["cursor"] == "cursor_2"  # triggers 401 fallback
    assert calls[2]["page"] == 2
    assert len({r["id"] for r in results}) == 2350


def test_chunked_pipeline_domain_filter_doi_dedup_and_lazy_genome(
    monkeypatch, client: TestClient, db_session: Session
):
    """Verify domain-by-domain chunked ingestion, duplicate-DOI prevention, cross-domain citations,
    compute_genomes=False default, and lazy genome generation on GET /api/v1/papers/{id}/genome."""

    def _fast_embed(texts: list[str]) -> np.ndarray:
        out = np.zeros((len(texts), 384), dtype=np.float32)
        for idx, txt in enumerate(texts):
            out[idx, idx % 384] = 1.0
            out[idx, (abs(hash(txt)) % 384)] += 0.5
        return out

    set_custom_embedder(_fast_embed)
    genome_service.clear_taxonomy_cache()

    try:
        def fake_fetch(query: str, domain: str, limit: int = 50, sort: str = "cited_by_count:desc", require_abstract: bool = True):
            if domain == "Robotics and Autonomous Systems":
                if sort == "cited_by_count:desc":
                    return [
                        openalex_client.parse_openalex_work(
                            _fake_openalex_work(1, refs=["https://openalex.org/W100002"], doi="https://doi.org/10.1000/shared"),
                            default_domain=domain,
                        ),
                        # Duplicate DOI under a different Work ID should be skipped
                        openalex_client.parse_openalex_work(
                            _fake_openalex_work(99, refs=[], doi="https://doi.org/10.1000/SHARED"),
                            default_domain=domain,
                        ),
                    ]
                return []
            if domain == "Cybersecurity and Privacy":
                if sort == "cited_by_count:desc":
                    return [
                        openalex_client.parse_openalex_work(
                            _fake_openalex_work(2, refs=[], doi="https://doi.org/10.1000/cyber.2"),
                            default_domain=domain,
                        )
                    ]
                return []
            return []

        monkeypatch.setattr("ml.pipeline.fetch_openalex_works", fake_fetch)

        summary = run_seed_pipeline(
            per_domain=10,
            domains=["Robotics and Autonomous Systems", "Cybersecurity and Privacy"],
            compute_genomes=False,
            skip_graph=True,
            db_session=db_session,
        )

        assert summary["domains_run"] == 2
        assert summary["inserted"] == 2
        assert summary["per_domain"]["Robotics and Autonomous Systems"]["skipped_dup_doi"] == 1
        assert summary["graph_recomputed"] is False

        # Second-pass cross-domain citation edge (W100001 -> W100002) was linked
        edges = list(db_session.execute(select(CitationEdge.source_paper_id, CitationEdge.target_paper_id)).all())
        assert ("W100001", "W100002") in edges

        # Zero duplicate DOIs
        dup_dois = db_session.execute(
            select(func.lower(Paper.doi), func.count())
            .where(Paper.doi.is_not(None))
            .group_by(func.lower(Paper.doi))
            .having(func.count() > 1)
        ).all()
        assert dup_dois == []

        # compute_genomes=False -> 0 genomes precomputed during seed
        assert db_session.scalar(select(func.count(PaperGenome.paper_id))) == 0

        # Lazy genome generation on first paper open via GET /api/v1/papers/{id}/genome
        resp = client.get("/api/v1/papers/W100001/genome")
        assert resp.status_code == 200
        assert resp.json()["source"] == "local_nlp"
        assert db_session.scalar(select(func.count(PaperGenome.paper_id))) == 1
    finally:
        set_custom_embedder(None)
        genome_service.clear_taxonomy_cache()
