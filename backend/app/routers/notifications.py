from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, select, update
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.models import Notification, User
from app.db.session import get_db
from app.schemas.api import NotificationItem, NotificationsResponse
from app.services.notification_service import seed_station_notifications_for_user

router = APIRouter()


@router.get("", response_model=NotificationsResponse)
def list_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> NotificationsResponse:
    rows = list(
        db.scalars(
            select(Notification)
            .where(Notification.user_id == current_user.id)
            .order_by(desc(Notification.created_at))
            .limit(50)
        ).all()
    )

    # Auto-generate real station digest alerts if user has stations and hasn't received any yet
    if not rows and current_user.stations:
        seed_station_notifications_for_user(db, current_user)
        rows = list(
            db.scalars(
                select(Notification)
                .where(Notification.user_id == current_user.id)
                .order_by(desc(Notification.created_at))
                .limit(50)
            ).all()
        )

    items = [
        NotificationItem(
            id=n.id,
            type=n.type,  # type: ignore[arg-type]
            title=n.title,
            description=n.description,
            paper_id=n.paper_id,
            metrics=dict(n.metrics or {}),
            is_read=n.is_read,
            created_at=n.created_at,
        )
        for n in rows
    ]
    unread = sum(1 for item in items if not item.is_read)
    return NotificationsResponse(items=items, unread_count=unread)


@router.patch("/{notification_id}/read", response_model=NotificationItem)
def mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> NotificationItem:
    notif = db.get(Notification, notification_id)
    if not notif or notif.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found."
        )
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return NotificationItem(
        id=notif.id,
        type=notif.type,  # type: ignore[arg-type]
        title=notif.title,
        description=notif.description,
        paper_id=notif.paper_id,
        metrics=dict(notif.metrics or {}),
        is_read=notif.is_read,
        created_at=notif.created_at,
    )


@router.patch("/read-all")
def mark_all_notifications_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict[str, int]:
    res = db.execute(
        update(Notification)
        .where(Notification.user_id == current_user.id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    db.commit()
    return {"updated": int(res.rowcount or 0)}
