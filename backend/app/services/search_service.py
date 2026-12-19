import math
from collections import Counter

import numpy as np
from sqlalchemy import Text, cast, desc, func, or_, select
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Session

from app.core.config import CANONICAL_DOMAINS
from app.db.models import Bookmark, CitationEdge, Paper, User
from app.services.embedding_service import embed_query, embed_texts


def search_papers_hybrid(
    db: Session,
    query: str | None = None,
    domains: list[str] | None = None,
    tags: list[str] | None = None,
    year_from: int | None = None,
    year_to: int | None = None,
    min_citations: int | None = None,
    sort_by: str = "relevance",
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[Paper], int, dict[str, float], str]:
    """Hybrid semantic (pgvector HNSW) + lexical (tsvector) search with real metadata filtering."""
    conditions = []

    if domains:
        conditions.append(Paper.primary_domain.in_(domains))

    if tags:
        # Match ANY selected tag in JSONB topics array OR primary_domain
        tag_arr = cast(tags, ARRAY(Text))
        conditions.append(
            or_(
                Paper.topics.op("?|")(tag_arr),
                Paper.primary_domain.in_(tags),
            )
        )

    if year_from is not None:
        conditions.append(Paper.year >= year_from)
    if year_to is not None:
        conditions.append(Paper.year <= year_to)
    if min_citations is not None and min_citations > 0:
        conditions.append(Paper.citations_count >= min_citations)

    clean_query = (query or "").strip()

    # Pure metadata browse when no text query is provided
    if not clean_query:
        total = int(db.scalar(select(func.count(Paper.id)).where(*conditions)) or 0)
        stmt = select(Paper).where(*conditions)
        if sort_by == "date":
            stmt = stmt.order_by(desc(Paper.year), desc(Paper.publication_date), desc(Paper.citations_count))
        else:
            stmt = stmt.order_by(desc(Paper.citations_count), desc(Paper.year))
        papers = list(db.scalars(stmt.offset(offset).limit(limit)).all())
        return papers, total, {}, "metadata_filter"

    # Hybrid semantic + lexical retrieval
    q_vec = embed_query(clean_query)
    ts_query = func.websearch_to_tsquery("english", clean_query)

    vec_sim = (1.0 - Paper.embedding.cosine_distance(q_vec)).label("vec_sim")
    fts_rank = func.coalesce(func.ts_rank_cd(Paper.search_tsv, ts_query), 0.0).label("fts_rank")
    title_match = Paper.title.ilike(f"%{clean_query}%")

    # Score combines semantic cosine similarity + bounded lexical FTS rank + exact title match boost
    hybrid_score = (
        0.72 * func.coalesce(vec_sim, 0.0)
        + 0.23 * func.least(fts_rank, 1.0)
        + func.cast(title_match, Paper.citations_count.type) * 0.12
    ).label("hybrid_score")

    # Relevance filter: semantic threshold OR full-text/title match (prevents unrelated noise)
    relevance_cond = or_(
        Paper.search_tsv.op("@@")(ts_query),
        title_match,
        (Paper.embedding.is_not(None)) & ((1.0 - Paper.embedding.cosine_distance(q_vec)) >= 0.24),
    )

    all_conds = [*conditions, relevance_cond]
    total = int(db.scalar(select(func.count(Paper.id)).where(*all_conds)) or 0)

    # If threshold yielded zero results (very niche query), fall back gracefully to top vector neighbors
    if total == 0:
        fallback_conds = [*conditions, Paper.embedding.is_not(None)]
        total = min(50, int(db.scalar(select(func.count(Paper.id)).where(*fallback_conds)) or 0))
        rows = db.execute(
            select(Paper, vec_sim)
            .where(*fallback_conds)
            .order_by(Paper.embedding.cosine_distance(q_vec))
            .offset(offset)
            .limit(limit)
        ).all()
        papers = [r[0] for r in rows]
        scores = {r[0].id: float(r[1] or 0.0) for r in rows}
        return papers, total, scores, "hybrid_semantic"

    stmt = select(Paper, hybrid_score).where(*all_conds)
    if sort_by == "date":
        stmt = stmt.order_by(desc(Paper.year), desc(hybrid_score))
    elif sort_by == "citations":
        stmt = stmt.order_by(desc(Paper.citations_count), desc(hybrid_score))
    else:
        stmt = stmt.order_by(desc(hybrid_score), desc(Paper.citations_count))

    rows = db.execute(stmt.offset(offset).limit(limit)).all()
    papers = [r[0] for r in rows]
    scores = {r[0].id: float(r[1] or 0.0) for r in rows}
    return papers, total, scores, "hybrid_semantic"


def find_similar_papers(
    db: Session,
    paper_id: str,
    limit: int = 6,
) -> tuple[list[Paper], dict[str, float]]:
    """Find semantically & citation-related papers using pgvector cosine similarity + citation boost."""
    target = db.get(Paper, paper_id)
    if not target:
        return [], {}

    # Direct citation neighbors get a small additive boost when re-ranking top vector candidates
    cited_ids = set(
        db.scalars(
            select(CitationEdge.target_paper_id).where(CitationEdge.source_paper_id == paper_id)
        ).all()
    )
    citing_ids = set(
        db.scalars(
            select(CitationEdge.source_paper_id).where(CitationEdge.target_paper_id == paper_id)
        ).all()
    )
    citation_neighbors = cited_ids | citing_ids

    if target.embedding is not None:
        vec_sim = (1.0 - Paper.embedding.cosine_distance(target.embedding)).label("vec_sim")
        rows = db.execute(
            select(Paper, vec_sim)
            .where(Paper.id != paper_id, Paper.embedding.is_not(None))
            .order_by(Paper.embedding.cosine_distance(target.embedding))
            .limit(max(limit * 3, 20))
        ).all()

        scored: list[tuple[Paper, float]] = []
        for p, sim in rows:
            boost = 0.08 if p.id in citation_neighbors else 0.0
            scored.append((p, min(1.0, float(sim or 0.0) + boost)))
        scored.sort(key=lambda item: item[1], reverse=True)
        top = scored[:limit]
        return [p for p, _ in top], {p.id: sc for p, sc in top}

    # Fallback if target lacks embedding
    fallback = list(
        db.scalars(
            select(Paper)
            .where(Paper.id != paper_id, Paper.primary_domain == target.primary_domain)
            .order_by(desc(Paper.citations_count))
            .limit(limit)
        ).all()
    )
    return fallback, {}


def _compute_user_taste_vector(
    db: Session, user: User
) -> tuple[list[float] | None, int, list[str]]:
    """Compute weighted centroid of bookmarked paper embeddings (0.7) + station/focus tag embeddings (0.3)."""
    bookmarked_embs = list(
        db.scalars(
            select(Paper.embedding)
            .join(Bookmark, Bookmark.paper_id == Paper.id)
            .where(Bookmark.user_id == user.id, Paper.embedding.is_not(None))
        ).all()
    )
    bookmark_count = len(bookmarked_embs)

    interest_terms = list(dict.fromkeys([*(user.focus_tags or []), *(user.stations or [])]))
    interest_vec: np.ndarray | None = None
    if interest_terms:
        mat = embed_texts(interest_terms)
        interest_vec = mat.mean(axis=0)
        norm = float(np.linalg.norm(interest_vec))
        if norm > 0:
            interest_vec = interest_vec / norm

    bookmark_vec: np.ndarray | None = None
    if bookmarked_embs:
        b_mat = np.asarray([np.asarray(e, dtype=np.float32) for e in bookmarked_embs], dtype=np.float32)
        bookmark_vec = b_mat.mean(axis=0)
        norm = float(np.linalg.norm(bookmark_vec))
        if norm > 0:
            bookmark_vec = bookmark_vec / norm

    if bookmark_vec is not None and interest_vec is not None:
        combined = 0.70 * bookmark_vec + 0.30 * interest_vec
    elif bookmark_vec is not None:
        combined = bookmark_vec
    elif interest_vec is not None:
        combined = interest_vec
    else:
        return None, 0, []

    norm = float(np.linalg.norm(combined))
    if norm > 0:
        combined = combined / norm
    return [float(x) for x in combined], bookmark_count, interest_terms[:6]


def get_personalized_recommendations(
    db: Session,
    user: User,
    limit: int = 12,
) -> tuple[list[Paper], dict[str, float], str, int, list[str]]:
    bookmarked_ids = set(
        db.scalars(select(Bookmark.paper_id).where(Bookmark.user_id == user.id)).all()
    )
    taste_vec, bookmark_signal_count, matched_topics = _compute_user_taste_vector(db, user)

    if taste_vec is None:
        stmt = select(Paper)
        if bookmarked_ids:
            stmt = stmt.where(Paper.id.notin_(bookmarked_ids))
        papers = list(db.scalars(stmt.order_by(desc(Paper.citations_count)).limit(limit)).all())
        return (
            papers,
            {},
            "Top high-impact papers across DiscoverScholars (bookmark papers or add focus tags to personalize).",
            0,
            [],
        )

    vec_sim = (1.0 - Paper.embedding.cosine_distance(taste_vec)).label("vec_sim")
    conds = [Paper.embedding.is_not(None)]
    if bookmarked_ids:
        conds.append(Paper.id.notin_(bookmarked_ids))

    rows = db.execute(
        select(Paper, vec_sim)
        .where(*conds)
        .order_by(Paper.embedding.cosine_distance(taste_vec))
        .limit(limit * 3)
    ).all()

    # Slight blend with log-citation authority so recommendations balance semantic match & academic impact
    ranked: list[tuple[Paper, float]] = []
    for p, sim in rows:
        sim_val = float(sim or 0.0)
        cite_boost = min(0.12, math.log1p(max(0, p.citations_count)) / 90.0)
        ranked.append((p, min(1.0, sim_val + cite_boost)))

    ranked.sort(key=lambda item: item[1], reverse=True)
    top = ranked[:limit]
    papers = [p for p, _ in top]
    scores = {p.id: sc for p, sc in top}

    if bookmark_signal_count > 0 and matched_topics:
        explanation = (
            f"Personalized from your {bookmark_signal_count} bookmarked "
            f"{'paper' if bookmark_signal_count == 1 else 'papers'} and interests in "
            f"{', '.join(matched_topics[:4])}."
        )
    elif bookmark_signal_count > 0:
        explanation = (
            f"Personalized from your {bookmark_signal_count} bookmarked "
            f"{'paper' if bookmark_signal_count == 1 else 'papers'} using semantic vector proximity."
        )
    else:
        explanation = f"Personalized for your selected stations & focus tags: {', '.join(matched_topics[:4])}."

    return papers, scores, explanation, bookmark_signal_count, matched_topics


def get_research_stations(
    db: Session,
    user: User,
    papers_per_station: int = 3,
) -> list[dict]:
    """Build personalized Dashboard Research Stations (music-mix metaphor) for user's chosen domains."""
    stations_list = [s for s in (user.stations or []) if s in CANONICAL_DOMAINS]
    if not stations_list:
        stations_list = CANONICAL_DOMAINS[:3]

    taste_vec, bookmark_count, matched_topics = _compute_user_taste_vector(db, user)
    output: list[dict] = []

    for domain in stations_list:
        total_in_domain = int(
            db.scalar(select(func.count(Paper.id)).where(Paper.primary_domain == domain)) or 0
        )
        if total_in_domain == 0:
            continue

        if taste_vec is not None:
            vec_sim = (1.0 - Paper.embedding.cosine_distance(taste_vec)).label("vec_sim")
            rows = db.execute(
                select(Paper, vec_sim)
                .where(Paper.primary_domain == domain, Paper.embedding.is_not(None))
                .order_by(Paper.embedding.cosine_distance(taste_vec))
                .limit(papers_per_station * 4)
            ).all()
            ranked = sorted(
                rows,
                key=lambda r: float(r[1] or 0.0) + min(0.15, math.log1p(max(0, r[0].citations_count)) / 75.0),
                reverse=True,
            )[:papers_per_station]
            papers = [r[0] for r in ranked]
            scores = {r[0].id: float(r[1] or 0.0) for r in ranked}
            subtitle = (
                f"Ranked by your {bookmark_count} bookmarks & focus tags"
                if bookmark_count > 0
                else (
                    f"Tuned to {', '.join(matched_topics[:2])}"
                    if matched_topics
                    else f"Top papers in {domain}"
                )
            )
        else:
            papers = list(
                db.scalars(
                    select(Paper)
                    .where(Paper.primary_domain == domain)
                    .order_by(desc(Paper.citations_count), desc(Paper.year))
                    .limit(papers_per_station)
                ).all()
            )
            scores = {}
            subtitle = f"High-impact papers in {domain}"

        output.append(
            {
                "id": domain.lower().replace(" ", "-"),
                "domain": domain,
                "subtitle": subtitle,
                "total_papers": total_in_domain,
                "papers": papers,
                "scores": scores,
            }
        )

    return output


def get_topics_catalog(db: Session, tags_per_domain: int = 12) -> list[dict]:
    """Return canonical domains with real paper counts and top corpus concept tags per domain."""
    rows = db.execute(select(Paper.primary_domain, Paper.topics)).all()
    domain_counts: Counter[str] = Counter()
    tags_by_domain: dict[str, Counter[str]] = {d: Counter() for d in CANONICAL_DOMAINS}

    for domain, topics in rows:
        if domain not in tags_by_domain:
            continue
        domain_counts[domain] += 1
        for tag in topics or []:
            if isinstance(tag, str) and tag.strip() and tag.strip().lower() != domain.lower():
                tags_by_domain[domain][tag.strip()] += 1

    catalog = []
    for domain in CANONICAL_DOMAINS:
        top_tags = [tag for tag, _ in tags_by_domain[domain].most_common(tags_per_domain)]
        catalog.append(
            {
                "domain": domain,
                "paper_count": domain_counts[domain],
                "top_tags": top_tags,
            }
        )
    return catalog
