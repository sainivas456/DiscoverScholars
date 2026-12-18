from datetime import UTC, datetime, timedelta

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.db.models import Notification, Paper, User


def seed_station_notifications_for_user(db: Session, user: User, max_items: int = 6) -> int:
    """Create real corpus-backed Station Digest & Trending alerts for a user (idempotent)."""
    stations = list(user.stations or [])
    if not stations:
        return 0

    existing_paper_ids = set(
        db.scalars(
            select(Notification.paper_id).where(
                Notification.user_id == user.id,
                Notification.paper_id.is_not(None),
            )
        ).all()
    )

    recent_cutoff_year = datetime.now(UTC).year - 3
    candidates = list(
        db.scalars(
            select(Paper)
            .where(
                Paper.primary_domain.in_(stations),
                Paper.year >= recent_cutoff_year,
            )
            .order_by(desc(Paper.citations_count), desc(Paper.year))
            .limit(max_items * 2)
        ).all()
    )

    if len(candidates) < max_items:
        fallback = list(
            db.scalars(
                select(Paper)
                .where(Paper.primary_domain.in_(stations))
                .order_by(desc(Paper.citations_count))
                .limit(max_items * 2)
            ).all()
        )
        seen = {p.id for p in candidates}
        for p in fallback:
            if p.id not in seen:
                candidates.append(p)
                seen.add(p.id)

    created = 0
    for idx, paper in enumerate(candidates):
        if created >= max_items:
            break
        if paper.id in existing_paper_ids:
            continue

        notif_type = "trending" if idx % 2 == 0 else "station_digest"
        if notif_type == "trending":
            title = f"High-Impact Paper in {paper.primary_domain}"
            description = (
                f"'{paper.title}' ({paper.year}) has accumulated "
                f"{paper.citations_count:,} citations in your {paper.primary_domain} station."
            )
        else:
            title = f"{paper.primary_domain} Station Digest"
            topics_str = ", ".join((paper.topics or [])[:3]) or paper.primary_domain
            description = (
                f"Recommended read matching {topics_str}: '{paper.title}' "
                f"by {', '.join((paper.authors_display or ['Researchers'])[:2])}."
            )

        db.add(
            Notification(
                user_id=user.id,
                type=notif_type,
                title=title,
                description=description,
                paper_id=paper.id,
                metrics={
                    "citation_count": paper.citations_count,
                    "year": paper.year,
                    "domain": paper.primary_domain,
                },
                is_read=False,
                created_at=datetime.now(UTC) - timedelta(hours=idx * 6),
            )
        )
        existing_paper_ids.add(paper.id)
        created += 1

    if created:
        db.commit()
    return created


def notify_users_of_synced_papers(db: Session, papers: list[Paper]) -> int:
    """After an OpenAlex sync inserts new papers, create real Station Digest alerts for matching users."""
    if not papers:
        return 0

    by_domain: dict[str, Paper] = {}
    for p in sorted(papers, key=lambda item: item.citations_count, reverse=True):
        if p.primary_domain not in by_domain:
            by_domain[p.primary_domain] = p

    users = list(db.scalars(select(User).where(User.is_active.is_(True))).all())
    created = 0
    for user in users:
        user_stations = set(user.stations or [])
        matched_domains = user_stations.intersection(by_domain.keys())
        for domain in matched_domains:
            top_paper = by_domain[domain]
            already = db.scalar(
                select(Notification.id).where(
                    Notification.user_id == user.id,
                    Notification.paper_id == top_paper.id,
                )
            )
            if already:
                continue
            db.add(
                Notification(
                    user_id=user.id,
                    type="station_digest",
                    title=f"New Sync in {domain}",
                    description=(
                        f"Fresh OpenAlex sync added '{top_paper.title}' ({top_paper.year}, "
                        f"{top_paper.citations_count:,} citations) to your {domain} station."
                    ),
                    paper_id=top_paper.id,
                    metrics={
                        "citation_count": top_paper.citations_count,
                        "year": top_paper.year,
                        "domain": domain,
                    },
                    is_read=False,
                )
            )
            created += 1

    if created:
        db.commit()
    return created
