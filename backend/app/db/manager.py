
"""
Database Manager Module for DiscoverScholars

Handles database initialization, connection management, and health checks.
"""

import os
import time
import logging
from sqlalchemy import create_engine, text
from sqlalchemy.exc import SQLAlchemyError, OperationalError
from sqlalchemy_utils import database_exists, create_database
from dotenv import load_dotenv

from app.db.database import engine, Base

# Configure logging
logging.basicConfig(level=logging.INFO, 
                    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Load environment variables
load_dotenv()

# Database connection string
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:123@localhost:5432/discoverdb")

def init_database(max_retries=5, retry_delay=5):
    """
    Initialize the database with retry logic
    
    Args:
        max_retries: Maximum number of connection attempts
        retry_delay: Seconds to wait between retries
    
    Returns:
        bool: True if database initialized successfully
    """
    retry_count = 0
    
    while retry_count < max_retries:
        try:
            logger.info(f"Attempting to initialize database (attempt {retry_count + 1}/{max_retries})")
            
            # Create database engine for initial connection
            temp_engine = create_engine(DATABASE_URL)
            
            # Create database if it doesn't exist
            if not database_exists(temp_engine.url):
                logger.info("Database does not exist. Creating...")
                create_database(temp_engine.url)
                logger.info("Database created successfully!")
            else:
                logger.info("Database already exists")
                
            # Create tables based on models
            logger.info("Creating tables from SQLAlchemy models...")
            Base.metadata.create_all(bind=engine)
            logger.info("Database tables created successfully!")
            
            # Verify connection and basic functionality
            with engine.connect() as connection:
                result = connection.execute(text("SELECT 1"))
                if result.scalar() == 1:
                    logger.info("Database connection verified.")
                    
                    # Create flag file to indicate successful initialization
                    with open(".db_initialized", "w") as flag_file:
                        flag_file.write(f"Database initialized at: {time.strftime('%Y-%m-%d %H:%M:%S')}")
                    
                    return True
            
        except OperationalError as e:
            retry_count += 1
            logger.warning(f"Database connection failed: {e}")
            
            if retry_count >= max_retries:
                logger.error(f"Failed to initialize database after {max_retries} attempts")
                return False
                
            logger.info(f"Retrying in {retry_delay} seconds... (Attempt {retry_count}/{max_retries})")
            time.sleep(retry_delay)
            
        except SQLAlchemyError as e:
            logger.error(f"SQLAlchemy error during database initialization: {e}")
            return False
            
        except Exception as e:
            logger.error(f"Unexpected error during database initialization: {e}")
            return False
    
    return False

def check_database_health():
    """
    Check if database connection is healthy
    
    Returns:
        dict: Health check results
    """
    try:
        with engine.connect() as connection:
            # Check basic connection
            start_time = time.time()
            result = connection.execute(text("SELECT 1"))
            connection_time = time.time() - start_time
            
            # Check if key tables exist
            tables_exist = True
            required_tables = ["users", "papers", "bookmarks", "topics"]
            for table in required_tables:
                try:
                    count_result = connection.execute(text(f"SELECT COUNT(*) FROM {table}"))
                    row_count = count_result.scalar()
                    logger.debug(f"Table '{table}' exists with {row_count} rows")
                except Exception as e:
                    logger.error(f"Error checking table '{table}': {e}")
                    tables_exist = False
            
            return {
                "status": "healthy",
                "connection_time_ms": round(connection_time * 1000, 2),
                "tables_exist": tables_exist
            }
            
    except Exception as e:
        logger.error(f"Database health check failed: {e}")
        return {
            "status": "unhealthy",
            "error": str(e)
        }
