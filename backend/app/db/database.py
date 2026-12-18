
from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
import os
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Database connection string with environment variables
DATABASE_URL = os.getenv(
    "DATABASE_URL", 
    "postgresql://postgres:123@localhost:5432/discoverdb"
)

# Make sure we don't have any placeholder text that could cause parsing issues
if "port" in DATABASE_URL and ":" not in DATABASE_URL.split("@")[-1]:
    # If we have a malformed URL with 'port' as a literal word, fix it
    DATABASE_URL = DATABASE_URL.replace(":port", ":5432")

# Create engine with proper connection pool settings for GCP Cloud SQL
engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,  # Check connections before using them
    pool_recycle=3600,   # Recycle connections hourly
    pool_size=10,        # Connection pool size
    max_overflow=20      # Allow up to 20 additional connections
)

# Create session factory
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Base class for models
Base = declarative_base()

# Dependency to get DB session
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
