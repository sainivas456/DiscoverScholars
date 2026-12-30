import logging
import time
from datetime import date
from typing import Any

import httpx
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

from app.core.config import CANONICAL_DOMAINS, get_settings

logger = logging.getLogger(__name__)

OPENALEX_BASE = "https://api.openalex.org"


def strip_openalex_id(uri: str | None) -> str:
    if not uri:
        return ""
    return uri.rstrip("/").split("/")[-1]


def reconstruct_abstract(inverted_index: dict[str, list[int]] | None) -> str:
    if not inverted_index or not isinstance(inverted_index, dict):
        return ""
    positions: dict[int, str] = {}
    for word, idxs in inverted_index.items():
        if not isinstance(idxs, list):
            continue
        for pos in idxs:
            if isinstance(pos, int):
                positions[pos] = word
    if not positions:
        return ""
    return " ".join(positions[i] for i in sorted(positions))


def infer_canonical_domain(query_or_domain: str, topics: list[str] | None = None) -> str:
    """Map an arbitrary query or OpenAlex topic list to one of the 8 canonical domains."""
    q = (query_or_domain or "").lower()
    for domain in CANONICAL_DOMAINS:
        if domain.lower() == q or domain.lower() in q:
            return domain

    text = f"{q} {' '.join(topics or [])}".lower()
    heuristics: list[tuple[str, tuple[str, ...]]] = [
        ("Quantum Computing", ("quantum", "qubit", "entanglement", "superconducting circuit")),
        (
            "Graph Neural Networks",
            ("graph neural", "gnn", "graph convolutional", "node embedding", "message passing"),
        ),
        (
            "Robotics and Autonomous Systems",
            (
                "robotics",
                "autonomous system",
                "motion planning",
                "robotic manipulation",
                "embodied ai",
                "humanoid",
                "slam",
                "autonomous vehicle",
            ),
        ),
        (
            "Cybersecurity and Privacy",
            (
                "cybersecurity",
                "intrusion detection",
                "cryptography",
                "differential privacy",
                "malware",
                "zero-knowledge",
                "adversarial attack",
                "privacy preserving",
                "network security",
            ),
        ),
        (
            "Data Science and Databases",
            (
                "database",
                "query optimization",
                "vector database",
                "lakehouse",
                "data engineering",
                "streaming analytics",
                "sql",
                "distributed data",
                "data warehouse",
            ),
        ),
        (
            "Human-Computer Interaction",
            (
                "human-computer interaction",
                "human computer interaction",
                "usability",
                "user experience",
                "human-ai",
                "accessibility",
                "virtual reality",
                "augmented reality",
                "interface design",
            ),
        ),
        (
            "Software Engineering",
            (
                "software engineering",
                "program analysis",
                "automated testing",
                "bug detection",
                "code generation",
                "static analysis",
                "software verification",
                "devops",
                "fuzzing",
            ),
        ),
        (
            "Materials and Computational Physics",
            (
                "materials science",
                "density functional theory",
                "computational physics",
                "interatomic potential",
                "crystal structure",
                "molecular dynamics",
                "condensed matter",
                "superconductor",
            ),
        ),
        (
            "Medicine and Health Informatics",
            (
                "medical informatics",
                "clinical prediction",
                "electronic health record",
                "medical ai",
                "clinical language model",
                "diagnostics",
                "radiology",
                "biomedical informatics",
                "healthcare",
            ),
        ),
        (
            "Mathematics and Statistics",
            (
                "statistical inference",
                "convex optimization",
                "probability theory",
                "stochastic",
                "causal inference",
                "bayesian",
                "differential equation",
                "combinatorics",
                "number theory",
            ),
        ),
        (
            "Natural Language Processing",
            (
                "natural language",
                "nlp",
                "language model",
                "llm",
                "transformer",
                "machine translation",
                "question answering",
                "text classification",
            ),
        ),
        (
            "Computer Vision",
            (
                "computer vision",
                "image recognition",
                "object detection",
                "segmentation",
                "convolutional neural",
                "visual",
                "diffusion model",
            ),
        ),
        (
            "Bioinformatics",
            (
                "bioinformatics",
                "genomic",
                "proteomic",
                "rna",
                "dna",
                "single-cell",
                "protein folding",
                "molecular biology",
            ),
        ),
        (
            "Neuroscience",
            (
                "neuroscience",
                "brain",
                "neural circuit",
                "cortex",
                "synap",
                "fmri",
                "cognitive",
                "neuron",
            ),
        ),
        (
            "Climate Science",
            (
                "climate",
                "global warming",
                "carbon",
                "atmospher",
                "greenhouse",
                "renewable energy",
                "earth system",
            ),
        ),
        (
            "Machine Learning",
            (
                "machine learning",
                "deep learning",
                "reinforcement learning",
                "neural network",
                "optimization",
                "artificial intelligence",
            ),
        ),
    ]
    for domain, keywords in heuristics:
        if any(kw in text for kw in keywords):
            return domain
    return "Machine Learning"


def parse_openalex_work(work: dict[str, Any], default_domain: str) -> dict[str, Any] | None:
    work_id = strip_openalex_id(work.get("id"))
    title = (work.get("display_name") or work.get("title") or "").strip()
    if not work_id or not title:
        return None

    abstract = reconstruct_abstract(work.get("abstract_inverted_index"))
    year = int(work.get("publication_year") or 0)
    if year < 1950 or year > 2030:
        return None

    pub_date: date | None = None
    raw_date = work.get("publication_date")
    if isinstance(raw_date, str):
        try:
            pub_date = date.fromisoformat(raw_date[:10])
        except ValueError:
            pub_date = None

    citations = int(work.get("cited_by_count") or 0)

    # Extract authors (structured + display names)
    authors: list[dict[str, Any]] = []
    authors_display: list[str] = []
    for idx, authorship in enumerate((work.get("authorships") or [])[:15]):
        author_obj = authorship.get("author") or {}
        a_id = strip_openalex_id(author_obj.get("id"))
        a_name = (author_obj.get("display_name") or "").strip()
        if not a_name:
            continue
        insts = authorship.get("institutions") or []
        inst_name = insts[0].get("display_name") if insts else None
        authors_display.append(a_name)
        if a_id:
            authors.append(
                {
                    "id": a_id,
                    "name": a_name,
                    "institution": inst_name,
                    "position": idx,
                }
            )

    # Extract topics/concepts
    topics_seen: list[str] = []
    for item in (work.get("topics") or [])[:6]:
        name = (item.get("display_name") or "").strip()
        if name and name not in topics_seen:
            topics_seen.append(name)
    for item in (work.get("concepts") or [])[:8]:
        name = (item.get("display_name") or "").strip()
        score = float(item.get("score") or 0)
        if name and score >= 0.25 and name not in topics_seen:
            topics_seen.append(name)
    for item in (work.get("keywords") or [])[:6]:
        name = (item.get("display_name") or item.get("keyword") or "").strip()
        if name and name not in topics_seen:
            topics_seen.append(name)

    primary_location = work.get("primary_location") or {}
    source = primary_location.get("source") or {}
    venue = source.get("display_name")
    landing_url = primary_location.get("landing_page_url") or work.get("doi")
    open_access = work.get("open_access") or {}
    pdf_url = primary_location.get("pdf_url") or open_access.get("oa_url")
    doi = work.get("doi")
    if isinstance(doi, str):
        doi = doi.strip()
        for prefix in ("https://doi.org/", "http://doi.org/", "https://dx.doi.org/", "http://dx.doi.org/"):
            if doi.lower().startswith(prefix):
                doi = doi[len(prefix) :].strip()
                break
        doi = doi[:255] if doi else None
    else:
        doi = None

    references = [
        strip_openalex_id(ref)
        for ref in (work.get("referenced_works") or [])
        if strip_openalex_id(ref)
    ]

    domain = (
        default_domain
        if default_domain in CANONICAL_DOMAINS
        else infer_canonical_domain(default_domain, topics_seen)
    )

    return {
        "id": work_id,
        "title": title,
        "abstract": abstract,
        "year": year,
        "publication_date": pub_date,
        "citations_count": citations,
        "primary_domain": domain,
        "topics": topics_seen[:12],
        "authors_display": authors_display,
        "authors": authors,
        "venue": venue[:255] if isinstance(venue, str) else None,
        "doi": doi,
        "landing_url": landing_url,
        "pdf_url": pdf_url,
        "references": references,
    }


def _headers() -> dict[str, str]:
    settings = get_settings()
    return {
        "User-Agent": f"DiscoverScholars/1.0 (mailto:{settings.openalex_mailto})",
        "Accept": "application/json",
    }


def _should_retry(exc: BaseException) -> bool:
    if isinstance(exc, httpx.TransportError):
        return True
    if isinstance(exc, httpx.HTTPStatusError):
        return exc.response.status_code in (429, 500, 502, 503, 504)
    return False


@retry(
    retry=retry_if_exception_type((httpx.HTTPStatusError, httpx.TransportError)),
    stop=stop_after_attempt(4),
    wait=wait_exponential(multiplier=1.0, min=1.0, max=12.0),
    reraise=True,
)
def _get_json_retryable(client: httpx.Client, url: str, params: dict[str, Any]) -> dict[str, Any]:
    resp = client.get(url, params=params, headers=_headers(), timeout=30.0)
    if resp.status_code in (429, 500, 502, 503, 504):
        resp.raise_for_status()
    return resp


def _get_json(client: httpx.Client, url: str, params: dict[str, Any]) -> dict[str, Any]:
    resp = _get_json_retryable(client, url, params)
    resp.raise_for_status()
    return resp.json()


def fetch_openalex_works(
    query: str,
    domain: str,
    limit: int = 50,
    sort: str = "cited_by_count:desc",
    require_abstract: bool = True,
) -> list[dict[str, Any]]:
    """Fetch works from OpenAlex REST API using cursor pagination (`cursor=*` -> `meta.next_cursor`).

    If OpenAlex rejects cursor paging past page 1 with HTTP 401/403 (2026 keyless policy when
    OPENALEX_API_KEY is unset), seamlessly falls back to OpenAlex's documented keyless page-number
    pagination (`page=2..50`, up to 10,000 results per query) without losing already-fetched works.
    """
    if limit <= 0:
        return []

    settings = get_settings()
    results: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    seen_dois: set[str] = set()

    filter_parts = ["type:article|preprint|review", "from_publication_date:2005-01-01"]
    if require_abstract:
        filter_parts.append("has_abstract:true")
    filter_expr = ",".join(filter_parts)

    def _collect_items(raw_items: list[dict[str, Any]]) -> None:
        for raw in raw_items:
            parsed = parse_openalex_work(raw, default_domain=domain)
            if not parsed or parsed["id"] in seen_ids:
                continue
            if require_abstract and len(parsed["abstract"]) < 40:
                continue
            doi_norm = parsed["doi"].lower() if parsed.get("doi") else None
            if doi_norm and doi_norm in seen_dois:
                continue
            seen_ids.add(parsed["id"])
            if doi_norm:
                seen_dois.add(doi_norm)
            results.append(parsed)
            if len(results) >= limit:
                break

    base_params: dict[str, Any] = {
        "search": query,
        "filter": filter_expr,
        "sort": sort,
        "mailto": settings.openalex_mailto,
    }
    if settings.openalex_api_key.strip():
        base_params["api_key"] = settings.openalex_api_key.strip()

    use_page_fallback = False
    cursor: str | None = "*"
    page_num = 1
    max_keyless_pages = 50  # OpenAlex allows page=1..50 (10,000 works/query) without an API key

    with httpx.Client() as client:
        while len(results) < limit:
            remaining = limit - len(results)
            per_page = min(200, max(50, remaining))
            params = {**base_params, "per-page": per_page}

            if not use_page_fallback:
                if not cursor:
                    break
                params["cursor"] = cursor
                try:
                    data = _get_json(client, f"{OPENALEX_BASE}/works", params)
                except httpx.HTTPStatusError as exc:
                    if exc.response.status_code in (401, 403) and cursor != "*":
                        logger.warning(
                            "OpenAlex cursor paging past page 1 returned %s (set OPENALEX_API_KEY "
                            "for unlimited cursor depth); continuing with keyless page=%d..%d.",
                            exc.response.status_code,
                            page_num,
                            max_keyless_pages,
                        )
                        use_page_fallback = True
                        continue
                    raise

                raw_items = data.get("results") or []
                if not raw_items:
                    break
                _collect_items(raw_items)
                if len(results) >= limit:
                    break

                next_cursor = (data.get("meta") or {}).get("next_cursor")
                if not next_cursor or next_cursor == cursor:
                    break
                cursor = next_cursor
                page_num += 1
            else:
                if page_num > max_keyless_pages:
                    break
                params["page"] = page_num
                try:
                    data = _get_json(client, f"{OPENALEX_BASE}/works", params)
                except httpx.HTTPStatusError as exc:
                    if exc.response.status_code in (401, 403):
                        logger.warning(
                            "OpenAlex page %d returned %s; stopping with %d works.",
                            page_num,
                            exc.response.status_code,
                            len(results),
                        )
                        break
                    raise

                raw_items = data.get("results") or []
                if not raw_items:
                    break
                _collect_items(raw_items)
                if len(results) >= limit or len(raw_items) < per_page:
                    break
                page_num += 1

            # Polite throttle on multi-page live fetches
            if page_num > 1 and limit > 200:
                time.sleep(0.05)

    return results


def search_openalex_authors(query: str, limit: int = 8) -> list[dict[str, Any]]:
    settings = get_settings()
    with httpx.Client() as client:
        data = _get_json(
            client,
            f"{OPENALEX_BASE}/authors",
            {
                "search": query,
                "per-page": limit,
                "mailto": settings.openalex_mailto,
            },
        )
    out: list[dict[str, Any]] = []
    for item in data.get("results") or []:
        author_id = strip_openalex_id(item.get("id"))
        if not author_id:
            continue
        insts = item.get("last_known_institutions") or []
        institution = insts[0].get("display_name") if insts else None
        summary_stats = item.get("summary_stats") or {}
        top_topics = [
            t.get("display_name")
            for t in (item.get("topics") or [])[:4]
            if t.get("display_name")
        ]
        out.append(
            {
                "id": author_id,
                "name": item.get("display_name") or author_id,
                "institution": institution,
                "works_count": int(item.get("works_count") or 0),
                "citations_count": int(item.get("cited_by_count") or 0),
                "h_index": int(summary_stats.get("h_index") or 0),
                "top_topics": top_topics,
            }
        )
    return out


def fetch_openalex_author_profile(author_id: str) -> dict[str, Any]:
    clean_id = strip_openalex_id(author_id)
    settings = get_settings()
    with httpx.Client() as client:
        item = _get_json(
            client,
            f"{OPENALEX_BASE}/authors/{clean_id}",
            {"mailto": settings.openalex_mailto},
        )
    insts = item.get("last_known_institutions") or []
    summary_stats = item.get("summary_stats") or {}
    return {
        "id": strip_openalex_id(item.get("id")) or clean_id,
        "name": item.get("display_name") or clean_id,
        "institution": insts[0].get("display_name") if insts else None,
        "works_count": int(item.get("works_count") or 0),
        "citations_count": int(item.get("cited_by_count") or 0),
        "h_index": int(summary_stats.get("h_index") or 0),
    }


def fetch_openalex_author_works(author_id: str, limit: int = 15) -> list[dict[str, Any]]:
    clean_id = strip_openalex_id(author_id)
    settings = get_settings()
    with httpx.Client() as client:
        data = _get_json(
            client,
            f"{OPENALEX_BASE}/works",
            {
                "filter": f"author.id:{clean_id}",
                "sort": "cited_by_count:desc",
                "per-page": min(50, limit),
                "mailto": settings.openalex_mailto,
            },
        )
    parsed_list: list[dict[str, Any]] = []
    for raw in data.get("results") or []:
        parsed = parse_openalex_work(raw, default_domain="auto")
        if parsed:
            parsed_list.append(parsed)
    return parsed_list
