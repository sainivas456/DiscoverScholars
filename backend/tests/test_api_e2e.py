from datetime import date

import numpy as np
import pytest
from app.services import genome_service
from app.services.embedding_service import set_custom_embedder
from app.services.ingest_service import upsert_parsed_works
from fastapi.testclient import TestClient
from ml.graph_analytics import compute_and_store_graph_layout
from sqlalchemy.orm import Session

# Deterministic keyword-axis embedder so integration tests run in milliseconds without loading PyTorch
AXES = [
    ("quantum", "qubit", "entanglement", "stabilizer", "error correction", "decoherence"),
    ("transformer", "attention", "language", "nlp", "bert", "translation", "text"),
    ("graph", "gnn", "node", "message passing", "citation", "network"),
    ("genomic", "bioinformatics", "protein", "rna", "single-cell", "dna"),
    ("climate", "carbon", "atmosphere", "warming", "renewable", "earth"),
    ("vision", "image", "convolutional", "detection", "segmentation"),
    ("benchmark", "evaluation", "ablation", "statistical", "proof", "theorem"),
    ("novel", "framework", "efficient", "survey", "open-source", "interpretability"),
]


def _deterministic_embed(texts: list[str]) -> np.ndarray:
    out = np.zeros((len(texts), 384), dtype=np.float32)
    for idx, txt in enumerate(texts):
        low = txt.lower()
        for axis_i, keywords in enumerate(AXES):
            score = sum(1.0 for kw in keywords if kw in low)
            base = axis_i * 40
            if score > 0:
                out[idx, base : base + 40] = score
        # Add small deterministic hash signal to avoid exact zero vectors
        h = abs(hash(low)) % 64
        out[idx, 320 + h] += 0.25
    return out


@pytest.fixture(autouse=True)
def deterministic_embeddings():
    set_custom_embedder(_deterministic_embed)
    genome_service.clear_taxonomy_cache()
    yield
    set_custom_embedder(None)
    genome_service.clear_taxonomy_cache()


def _seed_sample_corpus(db: Session):
    works = [
        {
            "id": "W1001",
            "title": "Attention Is All You Need: Transformer Models for NLP",
            "abstract": "We propose a novel transformer architecture relying entirely on self-attention for language translation and benchmark evaluation.",
            "year": 2017,
            "publication_date": date(2017, 6, 12),
            "citations_count": 90000,
            "primary_domain": "Natural Language Processing",
            "topics": ["Transformers", "Self-Attention", "Machine Translation"],
            "authors_display": ["Ashish Vaswani", "Noam Shazeer"],
            "authors": [
                {"id": "A1", "name": "Ashish Vaswani", "institution": "Google Brain", "position": 0},
                {"id": "A2", "name": "Noam Shazeer", "institution": "Google Brain", "position": 1},
            ],
            "venue": "NeurIPS",
            "doi": "10.48550/arXiv.1706.03762",
            "landing_url": "https://arxiv.org/abs/1706.03762",
            "pdf_url": "https://arxiv.org/pdf/1706.03762.pdf",
            "references": [],
        },
        {
            "id": "W1002",
            "title": "BERT: Bidirectional Transformer Pretraining for Language Understanding",
            "abstract": "We introduce bidirectional transformer pretraining evaluated on standardized NLP benchmarks and ablation studies.",
            "year": 2019,
            "publication_date": date(2019, 5, 24),
            "citations_count": 75000,
            "primary_domain": "Natural Language Processing",
            "topics": ["Transformers", "Pretraining", "Question Answering"],
            "authors_display": ["Jacob Devlin", "Ashish Vaswani"],
            "authors": [
                {"id": "A3", "name": "Jacob Devlin", "institution": "Google AI", "position": 0},
                {"id": "A1", "name": "Ashish Vaswani", "institution": "Google Brain", "position": 1},
            ],
            "venue": "NAACL",
            "doi": "10.18653/v1/N19-1423",
            "landing_url": "https://aclanthology.org/N19-1423",
            "pdf_url": "https://aclanthology.org/N19-1423.pdf",
            "references": ["W1001"],
        },
        {
            "id": "W2001",
            "title": "Fault-Tolerant Quantum Error Correction with Surface Codes",
            "abstract": "We present a quantum circuit framework for fault-tolerant stabilizer error correction mitigating qubit decoherence on superconducting hardware.",
            "year": 2024,
            "publication_date": date(2024, 3, 15),
            "citations_count": 620,
            "primary_domain": "Quantum Computing",
            "topics": ["Quantum Error Correction", "Qubits", "Surface Codes"],
            "authors_display": ["Alice Quantum", "Bob Stabilizer"],
            "authors": [
                {"id": "A10", "name": "Alice Quantum", "institution": "ETH Zurich", "position": 0},
                {"id": "A11", "name": "Bob Stabilizer", "institution": "MIT", "position": 1},
            ],
            "venue": "Nature",
            "doi": "10.1038/qec2024",
            "landing_url": "https://nature.com/articles/qec2024",
            "pdf_url": "https://arxiv.org/pdf/2403.00001.pdf",
            "references": [],
        },
        {
            "id": "W2002",
            "title": "Variational Quantum Algorithms for Noisy Qubit Processors",
            "abstract": "A scalable variational quantum circuit algorithm demonstrating noise resilience and quantum entanglement advantage.",
            "year": 2025,
            "publication_date": date(2025, 2, 10),
            "citations_count": 310,
            "primary_domain": "Quantum Computing",
            "topics": ["Quantum Algorithms", "Qubits", "Entanglement"],
            "authors_display": ["Alice Quantum", "Carol Gates"],
            "authors": [
                {"id": "A10", "name": "Alice Quantum", "institution": "ETH Zurich", "position": 0},
                {"id": "A12", "name": "Carol Gates", "institution": "Caltech", "position": 1},
            ],
            "venue": "PRX Quantum",
            "doi": "10.1103/prxquantum.2025",
            "landing_url": "https://journals.aps.org/prxquantum",
            "pdf_url": None,
            "references": ["W2001"],
        },
        {
            "id": "W3001",
            "title": "Graph Neural Networks for Citation Network Link Prediction",
            "abstract": "Message passing graph neural network learning node embeddings for citation graphs and recommender systems.",
            "year": 2023,
            "publication_date": date(2023, 9, 1),
            "citations_count": 1450,
            "primary_domain": "Graph Neural Networks",
            "topics": ["Graph Neural Networks", "Citation Graphs", "Node Embeddings"],
            "authors_display": ["Dana Graph"],
            "authors": [
                {"id": "A20", "name": "Dana Graph", "institution": "Stanford", "position": 0}
            ],
            "venue": "ICLR",
            "doi": None,
            "landing_url": "https://openreview.net/forum?id=gnn2023",
            "pdf_url": None,
            "references": ["W1001", "W1002"],
        },
        {
            "id": "W4001",
            "title": "Single-Cell RNA Sequencing for Multi-Omics Genomics",
            "abstract": "Bioinformatics pipeline for single-cell RNA transcriptomics and protein folding drug discovery.",
            "year": 2024,
            "publication_date": date(2024, 11, 20),
            "citations_count": 480,
            "primary_domain": "Bioinformatics",
            "topics": ["Single-Cell RNA", "Genomics", "Protein Folding"],
            "authors_display": ["Eve Bio"],
            "authors": [{"id": "A30", "name": "Eve Bio", "institution": "Broad Institute", "position": 0}],
            "venue": "Nature Biotechnology",
            "doi": None,
            "landing_url": "https://nature.com/bio2024",
            "pdf_url": None,
            "references": [],
        },
    ]
    upsert_parsed_works(db, works, compute_embeddings=True, compute_genomes=True)
    compute_and_store_graph_layout(db)


def _auth_headers(client: TestClient) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/signup",
        json={
            "name": "Test Researcher",
            "email": "e2e@example.edu",
            "password": "StrongPass1!",
            "user_type": "researcher",
        },
    )
    token = resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    client.post(
        "/api/v1/auth/onboarding",
        headers=headers,
        json={
            "stations": ["Natural Language Processing", "Quantum Computing"],
            "focus_tags": ["Transformers", "Qubits"],
            "has_completed_onboarding": True,
            "has_selected_topics": True,
        },
    )
    return headers


def test_hybrid_search_filters_sorting_and_similar_papers(client: TestClient, db_session: Session):
    _seed_sample_corpus(db_session)

    # Public search works without auth (broken Optional[User] bug is fixed!)
    res = client.get("/api/v1/papers", params={"query": "quantum qubit error correction"})
    assert res.status_code == 200
    body = res.json()
    assert body["search_mode"] == "hybrid_semantic"
    assert body["items"][0]["primary_domain"] == "Quantum Computing"

    # Multi-domain OR filter returns papers from BOTH domains (fixing legacy " | " ILIKE bug)
    multi = client.get(
        "/api/v1/papers",
        params=[("domain", "Quantum Computing"), ("domain", "Bioinformatics"), ("sort_by", "date")],
    )
    assert multi.status_code == 200
    returned_domains = {item["primary_domain"] for item in multi.json()["items"]}
    assert returned_domains == {"Quantum Computing", "Bioinformatics"}
    years = [item["year"] for item in multi.json()["items"]]
    assert years == sorted(years, reverse=True)

    # Similar papers endpoint returns nearest semantic + citation neighbors
    sim = client.get("/api/v1/papers/W1001/similar")
    assert sim.status_code == 200
    assert sim.json()["papers"][0]["id"] == "W1002"

    # Topics catalog exposes real corpus counts and tags
    catalog = client.get("/api/v1/papers/topics")
    assert catalog.status_code == 200
    domains_map = {d["domain"]: d for d in catalog.json()["domains"]}
    assert domains_map["Quantum Computing"]["paper_count"] == 2
    assert "Qubits" in domains_map["Quantum Computing"]["top_tags"]


def test_bookmark_feedback_loop_recommendations_and_stations(
    client: TestClient, db_session: Session
):
    _seed_sample_corpus(db_session)
    headers = _auth_headers(client)

    # Bookmark W2001 (Quantum Computing)
    bm = client.post("/api/v1/papers/W2001/bookmark", headers=headers)
    assert bm.status_code == 200
    assert bm.json()["is_bookmarked"] is True

    # GET /api/v1/papers/recommend works (not shadowed by /{paper_id}!), excludes W2001, boosts W2002
    rec = client.get("/api/v1/papers/recommend", headers=headers)
    assert rec.status_code == 200
    rec_body = rec.json()
    rec_ids = [p["id"] for p in rec_body["papers"]]
    assert "W2001" not in rec_ids
    assert rec_ids[0] == "W2002"
    assert rec_body["bookmark_signal_count"] == 1
    assert "1 bookmarked paper" in rec_body["explanation"]

    # Personalized stations return user's chosen stations with real papers
    stations = client.get("/api/v1/papers/stations", headers=headers)
    assert stations.status_code == 200
    station_domains = [s["domain"] for s in stations.json()["stations"]]
    assert station_domains == ["Natural Language Processing", "Quantum Computing"]

    # User bookmarks returns full PaperSummary objects with is_bookmarked=True
    saved = client.get("/api/v1/users/me/bookmarks", headers=headers)
    assert saved.status_code == 200
    assert len(saved.json()) == 1
    assert saved.json()[0]["id"] == "W2001"
    assert saved.json()[0]["is_bookmarked"] is True


def test_dynamic_paper_genome_differs_across_domains_and_llm_fallback(
    client: TestClient, db_session: Session
):
    _seed_sample_corpus(db_session)
    headers = _auth_headers(client)

    nlp_genome = client.get("/api/v1/papers/W1001/genome").json()
    quantum_genome = client.get("/api/v1/papers/W2001/genome").json()

    assert nlp_genome["source"] == "local_nlp"
    assert quantum_genome["source"] == "local_nlp"
    assert nlp_genome["summary"] != quantum_genome["summary"]

    nlp_top_method = nlp_genome["categories"][0]["attributes"][0]["name"]
    quantum_top_method = quantum_genome["categories"][0]["attributes"][0]["name"]
    assert nlp_top_method != quantum_top_method
    assert "Quantum" in quantum_top_method

    # Enhance without LLM configured returns clear 400 guidance
    enhance = client.post("/api/v1/papers/W2001/genome/enhance", headers=headers)
    assert enhance.status_code == 400
    assert "LLM_PROVIDER" in enhance.json()["detail"]


def test_real_graphs_analytics_and_notifications(client: TestClient, db_session: Session):
    _seed_sample_corpus(db_session)
    headers = _auth_headers(client)

    # Trigger paper view event so user activity heatmap has real data
    detail = client.get("/api/v1/papers/W1001", headers=headers)
    assert detail.status_code == 200

    # Global Citation Landscape returns real nodes, edges, modularity & homophily
    landscape = client.get("/api/v1/graph/landscape")
    assert landscape.status_code == 200
    land_body = landscape.json()
    assert land_body["metrics"]["node_count"] == 6
    assert land_body["metrics"]["edge_count"] == 4
    assert len(land_body["nodes"]) == 6
    assert len(land_body["edges"]) == 4

    # Paper citation ego-network
    ego = client.get("/api/v1/graph/paper/W1001/citations")
    assert ego.status_code == 200
    ego_ids = {n["id"] for n in ego.json()["nodes"]}
    assert {"W1001", "W1002", "W3001"}.issubset(ego_ids)

    # Paper co-authorship network (Vaswani coauthored with Shazeer & Devlin!)
    coauth = client.get("/api/v1/graph/paper/W1001/coauthors")
    assert coauth.status_code == 200
    author_ids = {n["id"] for n in coauth.json()["nodes"]}
    assert {"A1", "A2", "A3"}.issubset(author_ids)

    # Real analytics endpoints
    trends = client.get("/api/v1/analytics/topic-trends")
    assert trends.status_code == 200
    assert len(trends.json()) == 4

    growth = client.get("/api/v1/analytics/citation-growth")
    assert growth.status_code == 200
    assert sum(pt["papers"] for pt in growth.json()) >= 4

    activity = client.get(
        "/api/v1/analytics/research-activity",
        params={"timeframe": "week", "mode": "user"},
        headers=headers,
    )
    assert activity.status_code == 200
    assert activity.json()["mode"] == "user"
    assert sum(d["count"] for d in activity.json()["data"]) >= 1

    # Real notifications seeded from user's stations + mark read persistence
    notifs = client.get("/api/v1/notifications", headers=headers)
    assert notifs.status_code == 200
    notif_items = notifs.json()["items"]
    assert len(notif_items) >= 2
    first_id = notif_items[0]["id"]

    mark_one = client.patch(f"/api/v1/notifications/{first_id}/read", headers=headers)
    assert mark_one.status_code == 200
    assert mark_one.json()["is_read"] is True

    mark_all = client.patch("/api/v1/notifications/read-all", headers=headers)
    assert mark_all.status_code == 200
    after = client.get("/api/v1/notifications", headers=headers).json()
    assert after["unread_count"] == 0
