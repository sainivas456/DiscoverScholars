
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Dict, Any, Optional
from app.db.database import get_db
from app.db.models import User, Paper, Bookmark
from app.schemas import UserResponse, UserUpdateRequest, PaperResponse, SimilarPapersResponse, BookmarkResponse, RecommendationResponse
from app.routers.auth import get_current_user, user_to_response
import json
import uuid
from datetime import datetime

router = APIRouter()

@router.get("/{user_id}", response_model=UserResponse)
async def get_user_by_id(
    user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get user profile by user ID
    """
    # Check if the requested user exists
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )
    
    return user_to_response(user)

@router.put("/{user_id}", response_model=UserResponse)
async def update_user_profile(
    user_id: str,
    user_data: UserUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Update user profile information
    """
    # Check if user exists
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )
    
    # Check if current user is updating their own profile
    if current_user.id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot update other user's profile"
        )
    
    # Update allowed fields
    if user_data.name is not None:
        user.name = user_data.name
    if user_data.title is not None:
        user.title = user_data.title
    if user_data.institution is not None:
        user.institution = user_data.institution
    if user_data.interests is not None:
        user.interests = json.dumps(user_data.interests)
    
    # Update the user in the database
    user.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(user)
    
    return user_to_response(user)

@router.get("/{user_id}/bookmarks", response_model=List[PaperResponse])
async def get_user_bookmarks(
    user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get user bookmarked papers
    """
    # Check if user exists
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )
    
    # Check if current user is requesting their own bookmarks
    if current_user.id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot access other users' bookmarks"
        )
    
    # Get bookmarks
    bookmarks = db.query(Bookmark).filter(Bookmark.user_id == user_id).all()
    if not bookmarks:
        return []
    
    # Get papers for each bookmark
    paper_ids = [bookmark.paper_id for bookmark in bookmarks]
    papers = db.query(Paper).filter(Paper.id.in_(paper_ids)).all()
    
    # Convert to response format
    from app.routers.papers import paper_to_response
    return [paper_to_response(paper, current_user.id, db) for paper in papers]

@router.post("/{user_id}/papers/{paper_id}/download")
async def download_paper(
    user_id: str,
    paper_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Generate a download link for a paper
    """
    # Check if user exists and is the current user
    if current_user.id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot download papers for other users"
        )
    
    # Check if paper exists
    paper = db.query(Paper).filter(Paper.id == paper_id).first()
    if not paper:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Paper not found"
        )
    
    # In a real implementation, we'd generate a download URL or stream the PDF
    # For now, we'll return a mock download URL
    download_url = f"/api/papers/{paper_id}/download"
    
    return {"download_url": download_url, "filename": f"{paper.title.replace(' ', '_')}.pdf"}
