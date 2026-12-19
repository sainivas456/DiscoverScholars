import logging
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from ml.graph_analytics import compute_and_store_graph_layout
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import CANONICAL_DOMAINS
from app.core.deps import get_current_user
from app.db.models import SyncJob, User
from app.db.session import SessionLocal, get_db
from app.schemas.api import SyncJobResponse, SyncOpenAlexRequest
from app.services.ingest_service import upsert_parsed_works
from app.services.notification_service import notify_users_of_synced_papers
from app.services.openalex_client import fetch_openalex_works, infer_canonical_domain

logger = logging.getLogger(__name__)
router = APIRouter()


def _serialize_job(job: SyncJob) -> SyncJobResponse:
    return SyncJobResponse(
        id=str(job.id),
        query=job.query,
        domain=job.domain,
        status=job.status,  # type: ignore[arg-type]
        fetched_count=job.fetched_count,
        inserted_count=job.inserted_count,
        updated_count=job.updated_count,
        edges_added=job.edges_added,
        error_message=job.error_message,
        created_at=job.created_at,
        completed_at=job.completed_at,
    )


def _run_sync_job(job_id: uuid.UUID, query: str, domain: str, limit: int) -> None:
    db = SessionLocal()
    try:
        job = db.get(SyncJob, job_id)
        if not job:
            return
        job.status = "running"
        db.commit()

        works = fetch_openalex_works(
            query=query,
            domain=domain,
            limit=limit,
            sort="cited_by_count:desc",
            require_abstract=True,
        )
        stats = upsert_parsed_works(
            db,
            works,
            compute_embeddings=True,
            compute_genomes=True,
        )

        if stats.inserted > 0 or stats.edges_added > 0:
            compute_and_store_graph_layout(db)
            notify_users_of_synced_papers(db, stats.inserted_papers)

        job = db.get(SyncJob, job_id)
        if job:
            job.status = "completed"
            job.fetched_count = stats.fetched
            job.inserted_count = stats.inserted
            job.updated_count = stats.updated
            job.edges_added = stats.edges_added
            job.completed_at = datetime.now(UTC)
            db.commit()
    except Exception as exc:
        logger.exception("OpenAlex sync job %s failed", job_id)
        db.rollback()
        job = db.get(SyncJob, job_id)
        if job:
            job.status = "failed"
            job.error_message = str(exc)[:500]
            job.completed_at = datetime.now(UTC)
            db.commit()
    finally:
        db.close()


@router.post("/openalex", response_model=SyncJobResponse, status_code=status.HTTP_202_ACCEPTED)
def trigger_openalex_sync(
    payload: SyncOpenAlexRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SyncJobResponse:
    domain = (
        payload.domain
        if payload.domain and payload.domain in CANONICAL_DOMAINS
        else infer_canonical_domain(payload.query)
    )
    job = SyncJob(
        user_id=current_user.id,
        query=payload.query.strip(),
        domain=domain,
        status="queued",
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    background_tasks.add_task(_run_sync_job, job.id, job.query, job.domain, payload.limit)
    return _serialize_job(job)


@router.get("/jobs", response_model=list[SyncJobResponse])
def list_sync_jobs(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[SyncJobResponse]:
    jobs = list(
        db.scalars(
            select(SyncJob)
            .where(SyncJob.user_id == current_user.id)
            .order_by(desc(SyncJob.created_at))
            .limit(10)
        ).all()
    )
    return [_serialize_job(j) for j in jobs]


@router.get("/jobs/{job_id}", response_model=SyncJobResponse)
def get_sync_job(
    job_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SyncJobResponse:
    try:
        uid = uuid.UUID(job_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid job ID.") from exc
    job = db.get(SyncJob, uid)
    if not job or (job.user_id and job.user_id != current_user.id):
        raise HTTPException(status_code=404, detail="Sync job not found.")
    return _serialize_job(job)
