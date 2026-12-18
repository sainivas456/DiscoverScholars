from fastapi import APIRouter, Depends, HTTPException, status, Query, Body
from sqlalchemy.orm import Session
from typing import List, Optional, Dict, Any
from app.db.database import get_db
from app.db.models import User, Paper, Bookmark
from app.schemas import PaperResponse, PaperFilters, SimilarPapersResponse, BookmarkResponse, RecommendationResponse
from app.routers.auth import get_current_user
from app.services.search_service import (
    find_similar_papers,
    search_papers, 
    get_recommendations_for_user,
    get_trending_topics
)
import json
import uuid
from datetime import datetime

router = APIRouter()

def paper_to_response(paper: Paper, user_id: Optional[str] = None, db: Session = None) -> PaperResponse:
    """Convert a Paper model to a PaperResponse schema"""
    is_bookmarked = None
    if user_id and db:
        # Check if the paper is bookmarked by the user
        bookmark = db.query(Bookmark).filter(
            Bookmark.user_id == user_id,
            Bookmark.paper_id == paper.id
        ).first()
        is_bookmarked = bookmark is not None
        
    return PaperResponse(
        id=paper.id,
        title=paper.title,
        abstract=paper.abstract,
        year=paper.year,
        citations=paper.citations,
        authors=json.loads(paper.authors) if isinstance(paper.authors, str) else paper.authors,
        topics=json.loads(paper.topics) if paper.topics and isinstance(paper.topics, str) else None,
        is_bookmarked=is_bookmarked
    )

@router.get("", response_model=List[PaperResponse])
async def get_papers(
    query: Optional[str] = None,
    topic: Optional[List[str]] = Query(None),
    year_from: Optional[int] = None,
    year_to: Optional[int] = None,
    sort_by: str = "relevance",
    limit: int = Query(20, le=100),
    offset: int = 0,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user)
):
    """
    Search for papers with various filters
    """
    try:
        # Use search service to find papers
        papers = search_papers(
            query=query,
            db=db,
            topics=topic,
            year_from=year_from,
            year_to=year_to,
            limit=limit,
            offset=offset
        )
        
        # Convert to response format
        return [paper_to_response(paper, current_user.id if current_user else None, db) for paper in papers]
    
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error retrieving papers: {str(e)}"
        )

@router.get("/{paper_id}", response_model=PaperResponse)
async def get_paper(
    paper_id: str,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user)
):
    """
    Get paper by ID
    """
    paper = db.query(Paper).filter(Paper.id == paper_id).first()
    if not paper:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Paper not found"
        )
        
    return paper_to_response(paper, current_user.id if current_user else None, db)

@router.post("/{paper_id}/bookmark", response_model=BookmarkResponse)
async def toggle_bookmark(
    paper_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Toggle bookmark status for a paper
    """
    # Check if paper exists
    paper = db.query(Paper).filter(Paper.id == paper_id).first()
    if not paper:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Paper not found"
        )
    
    # Check if bookmark exists
    bookmark = db.query(Bookmark).filter(
        Bookmark.user_id == current_user.id,
        Bookmark.paper_id == paper_id
    ).first()
    
    if bookmark:
        # Remove bookmark
        db.delete(bookmark)
        db.commit()
        return BookmarkResponse(isBookmarked=False)
    else:
        # Add bookmark
        new_bookmark = Bookmark(
            user_id=current_user.id,
            paper_id=paper_id
        )
        db.add(new_bookmark)
        db.commit()
        return BookmarkResponse(isBookmarked=True)

@router.post("/save-mock-paper", response_model=BookmarkResponse)
async def save_mock_paper(
    paper_data: Dict[str, Any] = Body(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Save a mock paper to the database and bookmark it for the user
    """
    try:
        paper_id = paper_data.get("id")
        if not paper_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Paper ID is required"
            )
        
        # Check if paper already exists in database
        existing_paper = db.query(Paper).filter(Paper.id == paper_id).first()
        
        if not existing_paper:
            # Paper doesn't exist, create it
            new_paper = Paper(
                id=paper_id,
                title=paper_data.get("title", "Untitled Paper"),
                abstract=paper_data.get("abstract", ""),
                authors=json.dumps(paper_data.get("authors", [])),
                year=paper_data.get("year", 2023),
                citations=paper_data.get("citations", 0),
                topics=json.dumps(paper_data.get("topics", [])) if paper_data.get("topics") else None,
                doi=paper_data.get("doi"),
                url=paper_data.get("url"),
                pdf_url=paper_data.get("pdf_url")
            )
            db.add(new_paper)
            db.commit()
            db.refresh(new_paper)
            paper = new_paper
        else:
            paper = existing_paper
        
        # Check if bookmark exists
        bookmark = db.query(Bookmark).filter(
            Bookmark.user_id == current_user.id,
            Bookmark.paper_id == paper_id
        ).first()
        
        if bookmark:
            # Remove bookmark
            db.delete(bookmark)
            db.commit()
            return BookmarkResponse(isBookmarked=False)
        else:
            # Add bookmark
            new_bookmark = Bookmark(
                user_id=current_user.id,
                paper_id=paper_id
            )
            db.add(new_bookmark)
            db.commit()
            return BookmarkResponse(isBookmarked=True)
    
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error saving mock paper: {str(e)}"
        )

@router.get("/similar/{paper_id}", response_model=SimilarPapersResponse)
async def get_similar_papers(
    paper_id: str,
    limit: int = Query(10, le=50),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user)
):
    """
    Get papers similar to the specified paper
    """
    # Check if paper exists
    paper = db.query(Paper).filter(Paper.id == paper_id).first()
    if not paper:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Paper not found"
        )
    
    # Get similar papers
    similar_papers = find_similar_papers(paper_id, db, limit)
    
    return SimilarPapersResponse(
        papers=[
            paper_to_response(p, current_user.id if current_user else None, db) 
            for p in similar_papers
        ]
    )

@router.get("/trending/topics", response_model=List[dict])
async def get_trending_topics_api(
    timeframe: str = Query("month", regex="^(week|month|year)$"),
    db: Session = Depends(get_db)
):
    """
    Get trending topics based on recent paper activity
    """
    return get_trending_topics(db, timeframe)

@router.get("/recommend", response_model=RecommendationResponse)
async def get_paper_recommendations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get personalized paper recommendations for the current user
    """
    try:
        # Get user interests for explanation
        interests = json.loads(current_user.interests) if current_user.interests else []
        
        # Get recommendations
        recommended_papers = get_recommendations_for_user(current_user.id, db)
        
        explanation = f"Based on your interest in {', '.join(interests) if interests else 'recent research'}"
        
        return RecommendationResponse(
            papers=[paper_to_response(p, current_user.id, db) for p in recommended_papers],
            explanation=explanation
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error generating recommendations: {str(e)}"
        )

@router.post("/{paper_id}/download")
async def download_paper(
    paper_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Generate download URL for a paper
    """
    # Check if paper exists
    paper = db.query(Paper).filter(Paper.id == paper_id).first()
    if not paper:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Paper not found"
        )
    
    try:
        # In a real implementation, this would generate signed URLs or handle actual file downloads
        # For now, we'll return mock download information
        filename = f"{paper.title.replace(' ', '_').lower()}.pdf"
        download_url = f"https://example.com/papers/{paper_id}/download"
        
        # For demo purposes, create a record of this download
        # In a real app, this might track download counts, etc.
        
        return {
            "download_url": download_url,
            "filename": filename,
            "paper_id": paper_id,
            "timestamp": datetime.now().isoformat()
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error generating download: {str(e)}"
        )
