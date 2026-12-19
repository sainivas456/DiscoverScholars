import json
import logging
import re
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import yaml
from sqlalchemy.orm import Session

from app.core.config import BACKEND_DIR, get_settings
from app.db.models import Paper, PaperGenome
from app.schemas.api import GenomeAttribute, GenomeCategory, PaperGenomeResponse
from app.services.embedding_service import build_paper_embedding_text, embed_texts

logger = logging.getLogger(__name__)

TAXONOMY_PATH = BACKEND_DIR / "ml" / "taxonomy.yaml"
PILLAR_ORDER = ["Methodology", "Applications", "Evaluation", "Innovation"]

_taxonomy_lock = threading.Lock()
_taxonomy_cache: dict[str, tuple[list[str], np.ndarray]] | None = None


def _load_taxonomy_embeddings() -> dict[str, tuple[list[str], np.ndarray]]:
    global _taxonomy_cache
    if _taxonomy_cache is not None:
        return _taxonomy_cache

    with _taxonomy_lock:
        if _taxonomy_cache is not None:
            return _taxonomy_cache

        raw = yaml.safe_load(Path(TAXONOMY_PATH).read_text(encoding="utf-8"))
        cache: dict[str, tuple[list[str], np.ndarray]] = {}
        for pillar in PILLAR_ORDER:
            entries = raw.get(pillar, [])
            names = [e["name"] for e in entries]
            anchors = [f"{e['name']}: {e['anchor']}" for e in entries]
            embs = embed_texts(anchors)
            cache[pillar] = (names, embs)
        _taxonomy_cache = cache
        return cache


def clear_taxonomy_cache() -> None:
    """Reset cached taxonomy vectors (used when tests swap the embedder)."""
    global _taxonomy_cache
    with _taxonomy_lock:
        _taxonomy_cache = None


def _calibrate_similarity(sim: float) -> float:
    """Map raw MiniLM cosine similarity (~0.05..0.65) smoothly into readable 0.32..0.97 range."""
    clamped = max(-0.1, min(0.75, float(sim)))
    scaled = 0.32 + (clamped + 0.1) / 0.85 * 0.65
    return round(max(0.30, min(0.98, scaled)), 2)


def _extractive_summary(
    paper: Paper,
    categories: list[dict[str, Any]],
) -> str:
    abstract = (paper.abstract or "").strip()
    lead_sentence = ""
    if abstract:
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", abstract) if len(s.strip()) > 35]
        if sentences:
            lead_sentence = " ".join(sentences[:2])
            if len(lead_sentence) > 360:
                lead_sentence = lead_sentence[:357].rsplit(" ", 1)[0] + "..."

    top_meth = categories[0]["attributes"][0]["name"]
    top_app = categories[1]["attributes"][0]["name"]
    top_eval = categories[2]["attributes"][0]["name"]
    top_innov = categories[3]["attributes"][0]["name"]

    dna_line = (
        f"In {paper.primary_domain}, this work emphasizes {top_meth.lower()} "
        f"targeting {top_app.lower()}, evaluated primarily via {top_eval.lower()}, "
        f"with key innovation around {top_innov.lower()}."
    )
    return f"{lead_sentence} {dna_line}".strip() if lead_sentence else dna_line


def compute_local_genome_from_vector(
    paper: Paper, paper_vec: np.ndarray
) -> tuple[list[dict[str, Any]], str]:
    taxonomy = _load_taxonomy_embeddings()
    vec = np.asarray(paper_vec, dtype=np.float32)
    norm = float(np.linalg.norm(vec))
    if norm > 0:
        vec = vec / norm

    categories: list[dict[str, Any]] = []
    for pillar in PILLAR_ORDER:
        names, anchor_matrix = taxonomy[pillar]
        sims = anchor_matrix @ vec
        top_idx = np.argsort(sims)[::-1][:4]
        attrs = [
            {"name": names[int(i)], "value": _calibrate_similarity(float(sims[int(i)]))}
            for i in top_idx
        ]
        pillar_score = round(
            float(0.45 * attrs[0]["value"] + 0.30 * attrs[1]["value"] + 0.25 * attrs[2]["value"]),
            2,
        )
        categories.append(
            {
                "name": pillar,
                "score": min(0.98, max(0.35, pillar_score)),
                "attributes": attrs,
            }
        )

    summary = _extractive_summary(paper, categories)
    return categories, summary


def ensure_paper_genome(db: Session, paper: Paper) -> PaperGenome:
    existing = db.get(PaperGenome, paper.id)
    if existing:
        return existing

    if paper.embedding is not None:
        vec = np.asarray(paper.embedding, dtype=np.float32)
    else:
        text = build_paper_embedding_text(
            paper.title, paper.abstract or "", paper.primary_domain, list(paper.topics or [])
        )
        vec = embed_texts([text])[0]

    categories, summary = compute_local_genome_from_vector(paper, vec)
    settings = get_settings()
    genome = PaperGenome(
        paper_id=paper.id,
        categories=categories,
        summary=summary,
        source="local_nlp",
        model_name=settings.embedding_model_name.split("/")[-1],
        generated_at=datetime.now(UTC),
    )
    db.add(genome)
    db.commit()
    db.refresh(genome)
    return genome


def is_llm_configured() -> bool:
    settings = get_settings()
    if settings.llm_provider == "gemini":
        return bool(settings.gemini_api_key.strip())
    if settings.llm_provider == "openai":
        return bool(settings.openai_api_key.strip())
    if settings.llm_provider == "ollama":
        return bool(settings.ollama_base_url.strip() and settings.ollama_model.strip())
    return False


def _llm_prompt(paper: Paper) -> str:
    topics = ", ".join((paper.topics or [])[:8]) or paper.primary_domain
    return (
        "Analyze this academic research paper and return ONLY valid JSON matching this exact schema:\n"
        '{"categories": ['
        '{"name": "Methodology", "score": 0.0-1.0, "attributes": [{"name": "short specific method", "value": 0.0-1.0} x4]},'
        '{"name": "Applications", "score": 0.0-1.0, "attributes": [{"name": "short specific application", "value": 0.0-1.0} x4]},'
        '{"name": "Evaluation", "score": 0.0-1.0, "attributes": [{"name": "short specific evaluation method", "value": 0.0-1.0} x4]},'
        '{"name": "Innovation", "score": 0.0-1.0, "attributes": [{"name": "short specific innovation", "value": 0.0-1.0} x4]}'
        '], "summary": "2-3 sentence rigorous synthesis grounded strictly in this paper."}\n\n'
        f"Title: {paper.title}\n"
        f"Year: {paper.year} | Domain: {paper.primary_domain} | Venue: {paper.venue or 'Unknown'}\n"
        f"Topics: {topics}\n"
        f"Abstract: {(paper.abstract or '')[:2200]}\n"
    )


def _extract_json_block(raw_text: str) -> dict[str, Any]:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return json.loads(cleaned)


def _call_llm_provider(paper: Paper) -> tuple[dict[str, Any], str]:
    settings = get_settings()
    prompt = _llm_prompt(paper)

    if settings.llm_provider == "gemini":
        if not settings.gemini_api_key:
            raise ValueError("GEMINI_API_KEY is not configured.")
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{settings.gemini_model}:generateContent"
        )
        with httpx.Client(timeout=45.0) as client:
            resp = client.post(
                url,
                params={"key": settings.gemini_api_key},
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {
                        "temperature": 0.2,
                        "responseMimeType": "application/json",
                    },
                },
            )
            resp.raise_for_status()
            data = resp.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        return _extract_json_block(text), settings.gemini_model

    if settings.llm_provider == "openai":
        if not settings.openai_api_key:
            raise ValueError("OPENAI_API_KEY is not configured.")
        with httpx.Client(timeout=45.0) as client:
            resp = client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                json={
                    "model": settings.openai_model,
                    "temperature": 0.2,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {
                            "role": "system",
                            "content": "You are a scientific literature analyst. Return strictly valid JSON.",
                        },
                        {"role": "user", "content": prompt},
                    ],
                },
            )
            resp.raise_for_status()
            data = resp.json()
        text = data["choices"][0]["message"]["content"]
        return _extract_json_block(text), settings.openai_model

    if settings.llm_provider == "ollama":
        base = settings.ollama_base_url.rstrip("/")
        with httpx.Client(timeout=90.0) as client:
            resp = client.post(
                f"{base}/chat/completions",
                json={
                    "model": settings.ollama_model,
                    "temperature": 0.2,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {
                            "role": "system",
                            "content": "You are a scientific literature analyst. Return strictly valid JSON.",
                        },
                        {"role": "user", "content": prompt},
                    ],
                },
            )
            resp.raise_for_status()
            data = resp.json()
        text = data["choices"][0]["message"]["content"]
        return _extract_json_block(text), f"ollama/{settings.ollama_model}"

    raise ValueError(
        "No LLM provider configured. Set LLM_PROVIDER=gemini|openai|ollama in .env to enable AI enhancement."
    )


def enhance_paper_genome_with_llm(db: Session, paper: Paper) -> PaperGenome:
    parsed, model_name = _call_llm_provider(paper)

    # Validate returned structure strictly via Pydantic
    raw_cats = parsed.get("categories") or []
    by_name = {c.get("name"): c for c in raw_cats if isinstance(c, dict)}
    validated_categories: list[dict[str, Any]] = []
    for pillar in PILLAR_ORDER:
        cat_raw = by_name.get(pillar)
        if not cat_raw:
            raise ValueError(f"LLM response missing required category '{pillar}'")
        attrs = [
            GenomeAttribute(
                name=str(a["name"])[:80],
                value=max(0.0, min(1.0, float(a["value"]))),
            )
            for a in (cat_raw.get("attributes") or [])[:5]
        ]
        if not attrs:
            raise ValueError(f"LLM response missing attributes for '{pillar}'")
        cat = GenomeCategory(
            name=pillar,  # type: ignore[arg-type]
            score=max(0.0, min(1.0, float(cat_raw["score"]))),
            attributes=attrs,
        )
        validated_categories.append(cat.model_dump())

    summary = str(parsed.get("summary") or "").strip()
    if len(summary) < 20:
        raise ValueError("LLM response summary too short.")

    existing = db.get(PaperGenome, paper.id)
    now = datetime.now(UTC)
    if existing:
        existing.categories = validated_categories
        existing.summary = summary
        existing.source = "llm"
        existing.model_name = model_name
        existing.generated_at = now
        genome = existing
    else:
        genome = PaperGenome(
            paper_id=paper.id,
            categories=validated_categories,
            summary=summary,
            source="llm",
            model_name=model_name,
            generated_at=now,
        )
        db.add(genome)

    db.commit()
    db.refresh(genome)
    return genome


def serialize_genome(genome: PaperGenome) -> PaperGenomeResponse:
    settings = get_settings()
    cats = [GenomeCategory(**c) for c in genome.categories]
    return PaperGenomeResponse(
        paper_id=genome.paper_id,
        categories=cats,
        summary=genome.summary,
        source="llm" if genome.source == "llm" else "local_nlp",
        model_name=genome.model_name,
        generated_at=genome.generated_at,
        llm_available=is_llm_configured(),
        llm_provider=settings.llm_provider,
    )
