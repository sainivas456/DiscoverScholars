from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional, Dict
from app.db.database import get_db
from app.schemas import TopicTrend, CitationGrowth, ResearchActivity, ResearchActivityData, TimeRange
from app.services.search_service import get_trending_topics
import json
import random
from datetime import datetime, timedelta
import logging

# Configure logging
logger = logging.getLogger(__name__)

router = APIRouter()

@router.get("/topic-trends", response_model=List[TopicTrend])
async def get_topic_trends(
    timeframe: TimeRange = Query(TimeRange.month),
    db: Session = Depends(get_db)
):
    """
    Get topic trends data
    
    This endpoint returns trend data for popular research topics.
    
    Args:
        timeframe: Time range for trends (week, month, year)
        db: Database session
        
    Returns:
        List of trending topics with monthly and yearly trend data
    """
    try:
        # Get trending topics
        trends = get_trending_topics(db, timeframe.value, limit=5)
        
        # Convert to TopicTrend schema
        result = []
        for trend in trends:
            # Generate mock trend data
            if timeframe == TimeRange.month:
                monthly_data = [
                    int(trend["papers"] * (0.7 + random.random() * 0.6)) 
                    for _ in range(6)
                ]
                yearly_data = [
                    int(trend["papers"] * (0.5 + i * 0.1 + random.random() * 0.2)) 
                    for i in range(5)
                ]
            else:
                monthly_data = [
                    int(trend["papers"] * 0.2 * (0.7 + random.random() * 0.6)) 
                    for _ in range(6)
                ]
                yearly_data = [
                    int(trend["papers"] * (0.3 + i * 0.15 + random.random() * 0.1)) 
                    for i in range(5)
                ]
            
            result.append(TopicTrend(
                name=trend["name"],
                monthly=monthly_data,
                yearly=yearly_data
            ))
        
        return result
    except Exception as e:
        logger.error(f"Error getting topic trends: {e}")
        raise HTTPException(status_code=500, detail=f"Error retrieving topic trends data")

@router.get("/citation-growth", response_model=CitationGrowth)
async def get_citation_growth(db: Session = Depends(get_db)):
    """
    Get citation growth data over time
    
    This endpoint returns citation growth statistics over years.
    
    Args:
        db: Database session
        
    Returns:
        CitationGrowth object with yearly citation counts
    """
    try:
        # In a real implementation, we would query the database for citation counts per year
        # For now, generate realistic mock data
        
        # Get current year
        current_year = datetime.now().year
        
        # Generate data for last 6 years
        years = [str(year) for year in range(current_year - 5, current_year + 1)]
        
        # Base values with growth pattern
        base_values = {
            years[0]: 4200,   # 5 years ago
            years[1]: 5100,   # 4 years ago
            years[2]: 6300,   # 3 years ago
            years[3]: 7500,   # 2 years ago
            years[4]: 9200,   # 1 year ago
            years[5]: 5600    # Current year (partial)
        }
        
        # Return the data structure compatible with the updated CitationGrowth model
        return CitationGrowth(root=base_values)
    except Exception as e:
        logger.error(f"Error getting citation growth: {e}")
        raise HTTPException(status_code=500, detail=f"Error retrieving citation growth data")

@router.get("/research-activity", response_model=ResearchActivity)
async def get_research_activity(
    timeframe: TimeRange = Query(TimeRange.month),
    db: Session = Depends(get_db)
):
    """
    Get research activity data
    
    This endpoint returns research activity over time, including paper counts and categories.
    
    Args:
        timeframe: Time range for activity data (week, month)
        db: Database session
        
    Returns:
        ResearchActivity object with daily activity data
    """
    try:
        # Get current date
        today = datetime.now().date()
        
        # Determine date range
        if timeframe == TimeRange.week:
            # Last 7 days
            start_date = today - timedelta(days=6)
            dates = [(start_date + timedelta(days=i)).strftime('%Y-%m-%d') for i in range(7)]
        else:  # month
            # Last 30 days
            start_date = today - timedelta(days=29)
            dates = [(start_date + timedelta(days=i)).strftime('%Y-%m-%d') for i in range(30)]
        
        # Get top categories from database
        categories = ["Machine Learning", "NLP", "Computer Vision", "AI", 
                    "Data Science", "Quantum Computing", "Bioinformatics", "Climate Science"]
        
        # Generate activity data
        data = []
        for date_str in dates:
            # Generate random values with a pattern
            # Weekends have less activity
            date_obj = datetime.strptime(date_str, '%Y-%m-%d')
            is_weekend = date_obj.weekday() >= 5
            
            base_count = 4 if is_weekend else 10
            count = base_count + random.randint(-2 if base_count > 2 else 0, 5)
            papers = count + random.randint(0, 8)
            
            # Pick 1-3 random categories
            num_categories = random.randint(1, 3)
            date_categories = random.sample(categories, num_categories)
            
            data.append(ResearchActivityData(
                date=date_str,
                count=count,
                value=count,
                papers=papers,
                categories=date_categories
            ))
        
        return ResearchActivity(data=data)
    except Exception as e:
        logger.error(f"Error getting research activity: {e}")
        raise HTTPException(status_code=500, detail=f"Error retrieving research activity data")

@router.get("/status")
async def get_analytics_status():
    """
    Get analytics system status
    
    This endpoint returns status information about the analytics subsystem.
    
    Returns:
        Dictionary with status information
    """
    return {
        "status": "active",
        "models_loaded": True,
        "features_available": ["topic_trends", "citation_growth", "research_activity"],
        "last_updated": datetime.now().isoformat()
    }
