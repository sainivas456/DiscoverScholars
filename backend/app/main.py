
from fastapi import FastAPI, Depends, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
import uvicorn
import time
import logging
from app.routers import auth, users, papers, graph, analytics
from app.db.database import engine, Base
from app.db.manager import check_database_health
from app.services.model_loader import ModelLoader

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    handlers=[
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)

# Initialize application
app = FastAPI(
    title="DiscoverScholars API",
    description="Backend for DiscoverScholars research platform",
    version="1.0.0"
)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, replace with specific origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Add request logging middleware
@app.middleware("http")
async def log_requests(request: Request, call_next):
    start_time = time.time()
    
    # Log request details
    logger.info(f"Request: {request.method} {request.url.path}")
    
    # Process request and measure time
    try:
        response = await call_next(request)
        process_time = time.time() - start_time
        
        # Log response time
        logger.info(f"Response: {response.status_code} - Completed in {process_time:.4f}s")
        
        # Add processing time header
        response.headers["X-Process-Time"] = str(process_time)
        return response
    except Exception as e:
        # Log error
        logger.error(f"Request error: {str(e)}")
        process_time = time.time() - start_time
        
        # Return error response
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error"}
        )

# Global exception handler
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Global exception: {str(exc)}")
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected error occurred"}
    )

# Validation exception handler
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    logger.warning(f"Validation error: {str(exc)}")
    return JSONResponse(
        status_code=422,
        content={"detail": "Validation error", "errors": exc.errors()}
    )

# Import ORCID router
from app.routers import orcid

# Include routers
app.include_router(auth.router, prefix="/api/auth", tags=["Authentication"])
app.include_router(orcid.router, prefix="/api/auth/orcid", tags=["ORCID Authentication"])
app.include_router(users.router, prefix="/api/users", tags=["Users"])
app.include_router(papers.router, prefix="/api/papers", tags=["Papers"])
app.include_router(graph.router, prefix="/api/graph", tags=["Graph"])
app.include_router(analytics.router, prefix="/api/analytics", tags=["Analytics"])

@app.on_event("startup")
async def startup_event():
    """
    Application startup event handler
    - Validates database connection
    - Preloads ML models
    """
    logger.info("Starting DiscoverScholars API...")
    
    # Check database health
    db_health = check_database_health()
    if db_health["status"] != "healthy":
        logger.warning(f"Database health check failed: {db_health}")
        # We will continue to start the app, but log a warning
    else:
        logger.info("Database health check passed")
    
    # Initialize models
    try:
        model_loader = ModelLoader()
        status = model_loader.get_initialization_status()
        logger.info(f"Model initialization status: {status['models_loaded']}/{status['total_models']} models loaded")
        
        if status["errors"]:
            logger.warning(f"Some models failed to load: {len(status['errors'])} errors")
    except Exception as e:
        logger.error(f"Error during model initialization: {str(e)}")
    
    logger.info("DiscoverScholars API started successfully")

@app.get("/")
async def root():
    return {"message": "Welcome to DiscoverScholars API"}

@app.get("/health")
async def health_check():
    """
    API health check endpoint
    Returns health status of the API and its dependencies
    """
    # Check database health
    db_health = check_database_health()
    
    # Check model availability
    try:
        model_loader = ModelLoader()
        model_status = model_loader.get_initialization_status()
        models_health = "healthy" if model_status["models_loaded"] > 0 else "degraded"
    except Exception as e:
        models_health = "unhealthy"
        logger.error(f"Model health check error: {str(e)}")
    
    # Determine overall health
    if db_health["status"] == "healthy" and models_health == "healthy":
        status_code = 200
        overall_status = "healthy"
    elif db_health["status"] == "unhealthy":
        status_code = 500
        overall_status = "unhealthy"
    else:
        status_code = 200  # Still return 200 but with degraded status
        overall_status = "degraded"
    
    return JSONResponse(
        status_code=status_code, 
        content={
            "status": overall_status,
            "database": db_health,
            "models": {
                "status": models_health,
                "loaded": model_status["models_loaded"] if "model_status" in locals() else 0,
                "total": model_status["total_models"] if "model_status" in locals() else 0
            },
            "api_version": app.version
        }
    )

if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
