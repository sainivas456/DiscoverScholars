import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.db.session import check_database_health
from app.routers import analytics, auth, graph, notifications, papers, sync, users

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger("discoverscholars")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    logger.info("Starting DiscoverScholars API v1.0 (env=%s)", settings.environment)
    db_health = check_database_health()
    logger.info("Database health on startup: %s", db_health)
    yield
    logger.info("Shutting down DiscoverScholars API")


settings = get_settings()

app = FastAPI(
    title="DiscoverScholars API",
    description="AI-powered academic paper discovery, semantic search, Paper Genome & citation graph API.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
)


@app.middleware("http")
async def request_timing_middleware(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    elapsed = time.perf_counter() - start
    response.headers["X-Process-Time"] = f"{elapsed:.4f}"
    logger.info("%s %s -> %s (%.3fs)", request.method, request.url.path, response.status_code, elapsed)
    return response


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={"detail": "Validation error", "errors": exc.errors()},
    )


app.include_router(auth.router, prefix="/api/v1/auth", tags=["Authentication"])
app.include_router(users.router, prefix="/api/v1/users", tags=["Users"])
app.include_router(papers.router, prefix="/api/v1/papers", tags=["Papers & Recommendations"])
app.include_router(graph.router, prefix="/api/v1/graph", tags=["Citation & Collaboration Graphs"])
app.include_router(analytics.router, prefix="/api/v1/analytics", tags=["Analytics"])
app.include_router(notifications.router, prefix="/api/v1/notifications", tags=["Research Updates"])
app.include_router(sync.router, prefix="/api/v1/sync", tags=["OpenAlex Sync"])


@app.get("/")
def root():
    return {"name": "DiscoverScholars API", "version": app.version, "docs": "/docs"}


@app.get("/health")
def health_check():
    cfg = get_settings()
    db_health = check_database_health()
    overall = db_health.get("status", "unhealthy")
    status_code = 200 if overall in ("healthy", "degraded") else 503
    return JSONResponse(
        status_code=status_code,
        content={
            "status": overall,
            "database": db_health,
            "embedding_model": cfg.embedding_model_name,
            "llm_provider": cfg.llm_provider,
            "api_version": app.version,
        },
    )
