from collections import Counter, defaultdict
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import CANONICAL_DOMAINS
from app.core.deps import get_optional_user
from app.db.models import Paper, User, UserEvent
from app.db.session import get_db
from app.schemas.api import (
    ActivityDayPoint,
    CitationGrowthPoint,
    DomainTrendItem,
    ResearchActivityResponse,
)

router = APIRouter()


@router.get("/topic-trends", response_model=list[DomainTrendItem])
def get_topic_trends(
    db: Session = Depends(get_db),
) -> list[DomainTrendItem]:
    """Compute real corpus paper counts, recent vs prior growth %, and yearly time series per domain."""
    current_year = datetime.now(UTC).year
    rows = db.execute(
        select(
            Paper.primary_domain,
            Paper.year,
            func.count(Paper.id),
            func.coalesce(func.sum(Paper.citations_count), 0),
        )
        .group_by(Paper.primary_domain, Paper.year)
    ).all()

    by_domain_year: dict[str, dict[int, int]] = defaultdict(lambda: defaultdict(int))
    domain_totals: Counter[str] = Counter()
    domain_citations: Counter[str] = Counter()

    for domain, year, count, cites in rows:
        if domain not in CANONICAL_DOMAINS:
            continue
        by_domain_year[domain][int(year)] += int(count)
        domain_totals[domain] += int(count)
        domain_citations[domain] += int(cites or 0)

    # Compare recent 3 years vs prior 3 years for honest growth calculation
    recent_years = set(range(current_year - 2, current_year + 1))
    prior_years = set(range(current_year - 5, current_year - 2))
    series_years = list(range(current_year - 4, current_year + 1))

    items: list[DomainTrendItem] = []
    for domain in CANONICAL_DOMAINS:
        total = domain_totals[domain]
        if total == 0:
            continue
        yr_map = by_domain_year[domain]
        recent_count = sum(yr_map.get(y, 0) for y in recent_years)
        prior_count = sum(yr_map.get(y, 0) for y in prior_years)
        if prior_count > 0:
            growth_pct = round(((recent_count - prior_count) / prior_count) * 100.0, 1)
        elif recent_count > 0:
            growth_pct = 100.0
        else:
            growth_pct = 0.0

        yearly = [yr_map.get(y, 0) for y in series_years]
        items.append(
            DomainTrendItem(
                name=domain,
                papers=total,
                recent_papers=recent_count,
                growth_pct=growth_pct,
                citations=domain_citations[domain],
                monthly=[],
                yearly=yearly,
            )
        )

    items.sort(key=lambda item: (item.papers, item.citations), reverse=True)
    return items


@router.get("/citation-growth", response_model=list[CitationGrowthPoint])
def get_citation_growth(
    years: int = Query(default=10, ge=3, le=25),
    db: Session = Depends(get_db),
) -> list[CitationGrowthPoint]:
    """Return real yearly corpus publication counts and total citation volume."""
    current_year = datetime.now(UTC).year
    start_year = current_year - years + 1
    rows = db.execute(
        select(
            Paper.year,
            func.count(Paper.id),
            func.coalesce(func.sum(Paper.citations_count), 0),
        )
        .where(Paper.year >= start_year, Paper.year <= current_year)
        .group_by(Paper.year)
        .order_by(Paper.year)
    ).all()

    by_year = {int(yr): (int(cnt), int(cites or 0)) for yr, cnt, cites in rows}
    return [
        CitationGrowthPoint(
            year=yr,
            papers=by_year.get(yr, (0, 0))[0],
            citations=by_year.get(yr, (0, 0))[1],
        )
        for yr in range(start_year, current_year + 1)
    ]


@router.get("/research-activity", response_model=ResearchActivityResponse)
def get_research_activity(
    timeframe: str = Query(default="month", pattern="^(week|month|year)$"),
    mode: str = Query(default="user", pattern="^(user|corpus)$"),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> ResearchActivityResponse:
    """Return real daily activity counts from user_events (user mode) or corpus publication dates."""
    today = datetime.now(UTC).date()
    days = 7 if timeframe == "week" else (30 if timeframe == "month" else 180)
    start_date = today - timedelta(days=days - 1)
    date_keys = [(start_date + timedelta(days=i)).isoformat() for i in range(days)]

    effective_mode = "user" if (mode == "user" and current_user is not None) else "corpus"

    if effective_mode == "user" and current_user is not None:
        since_dt = datetime.combine(start_date, datetime.min.time(), tzinfo=UTC)
        events = db.execute(
            select(UserEvent.created_at, UserEvent.paper_id, UserEvent.metadata_json)
            .where(UserEvent.user_id == current_user.id, UserEvent.created_at >= since_dt)
        ).all()

        day_counts: Counter[str] = Counter()
        day_papers: dict[str, set[str]] = defaultdict(set)
        day_domains: dict[str, Counter[str]] = defaultdict(Counter)

        for created_at, paper_id, meta in events:
            d_key = created_at.date().isoformat()
            day_counts[d_key] += 1
            if paper_id:
                day_papers[d_key].add(paper_id)
            if isinstance(meta, dict):
                dom = meta.get("domain")
                if isinstance(dom, str) and dom:
                    day_domains[d_key][dom] += 1
                for d in meta.get("domains") or []:
                    if isinstance(d, str) and d:
                        day_domains[d_key][d] += 1

        data = [
            ActivityDayPoint(
                date=d_key,
                count=day_counts[d_key],
                papers=len(day_papers[d_key]),
                categories=[c for c, _ in day_domains[d_key].most_common(3)],
            )
            for d_key in date_keys
        ]
        return ResearchActivityResponse(
            mode="user",
            timeframe=timeframe,  # type: ignore[arg-type]
            data=data,
        )

    # Corpus publication activity (aggregated over real publication_date rows in Postgres)
    rows = db.execute(
        select(Paper.publication_date, Paper.primary_domain)
        .where(
            Paper.publication_date.is_not(None),
            Paper.publication_date >= start_date,
            Paper.publication_date <= today,
        )
    ).all()

    # If the corpus's most recent publications are slightly older than today, anchor to latest pub_date
    if not rows:
        latest_pub = db.scalar(select(func.max(Paper.publication_date)))
        if latest_pub:
            start_date = latest_pub - timedelta(days=days - 1)
            date_keys = [(start_date + timedelta(days=i)).isoformat() for i in range(days)]
            rows = db.execute(
                select(Paper.publication_date, Paper.primary_domain).where(
                    Paper.publication_date.is_not(None),
                    Paper.publication_date >= start_date,
                    Paper.publication_date <= latest_pub,
                )
            ).all()

    day_counts = Counter()
    day_domains = defaultdict(Counter)
    for pub_date, domain in rows:
        d_key = pub_date.isoformat()
        day_counts[d_key] += 1
        if domain:
            day_domains[d_key][domain] += 1

    data = [
        ActivityDayPoint(
            date=d_key,
            count=day_counts[d_key],
            papers=day_counts[d_key],
            categories=[c for c, _ in day_domains[d_key].most_common(3)],
        )
        for d_key in date_keys
    ]
    return ResearchActivityResponse(
        mode="corpus",
        timeframe=timeframe,  # type: ignore[arg-type]
        data=data,
    )
