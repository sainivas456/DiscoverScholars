
"""
Search Service for DiscoverScholars

This module provides functions for paper search, similarity, and recommendations.
It integrates with the ML models generated from the notebooks.
"""

import os
import pickle
import numpy as np
import json
from pathlib import Path
from typing import List, Dict, Any, Optional, Tuple
import logging

from sqlalchemy.orm import Session
from app.db.models import Paper, User, Bookmark

# Configure logging
logger = logging.getLogger(__name__)

# Model paths
MODELS_DIR = os.getenv("MODELS_DIR", "models")

# Model file paths
BERT_NN_PATH = os.path.join(MODELS_DIR, "bert_nn.pkl")
TFIDF_NN_PATH = os.path.join(MODELS_DIR, "tfidf_nn.pkl")
PAPER_ID_INDEX_PATH = os.path.join(MODELS_DIR, "paper_id_to_index.pkl")
PAPER_RECS_PATH = os.path.join(MODELS_DIR, "paper_recs_bert.pkl")

# Lazy loaded models
_bert_nn = None
_tfidf_nn = None
_paper_id_to_index = None
_paper_recs = None
_paper_embeddings = None

def _load_model(path: str, model_name: str):
    """Load a model from a pickle file"""
    if not os.path.exists(path):
        logger.warning(f"{model_name} model file not found at {path}")
        return None
    
    try:
        with open(path, "rb") as f:
            model = pickle.load(f)
        logger.info(f"Loaded {model_name} model from {path}")
        return model
    except Exception as e:
        logger.error(f"Error loading {model_name} model: {e}")
        return None

def get_bert_nn():
    """Get BERT nearest neighbors model"""
    global _bert_nn
    if _bert_nn is None:
        _bert_nn = _load_model(BERT_NN_PATH, "BERT nearest neighbors")
    return _bert_nn

def get_tfidf_nn():
    """Get TF-IDF nearest neighbors model"""
    global _tfidf_nn
    if _tfidf_nn is None:
        _tfidf_nn = _load_model(TFIDF_NN_PATH, "TF-IDF nearest neighbors")
    return _tfidf_nn

def get_paper_id_to_index():
    """Get paper ID to index mapping"""
    global _paper_id_to_index
    if _paper_id_to_index is None:
        _paper_id_to_index = _load_model(PAPER_ID_INDEX_PATH, "paper ID to index mapping")
    return _paper_id_to_index

def get_paper_recs():
    """Get paper recommendations"""
    global _paper_recs
    if _paper_recs is None:
        _paper_recs = _load_model(PAPER_RECS_PATH, "paper recommendations")
    return _paper_recs

def get_paper_embeddings():
    """Get paper embeddings"""
    global _paper_embeddings
    if _paper_embeddings is None:
        path = os.path.join(MODELS_DIR, "bert_embeddings.pkl")
        _paper_embeddings = _load_model(path, "paper embeddings")
    return _paper_embeddings

def find_similar_papers(paper_id: str, db: Session, limit: int = 10) -> List[Dict[str, Any]]:
    """Find papers similar to the given paper ID"""
    # First try to use pre-computed recommendations
    paper_recs = get_paper_recs()
    if paper_recs and paper_id in paper_recs:
        # Get similar paper IDs from recommendations
        similar_ids = paper_recs[paper_id][:limit]
        # Fetch papers from database
        similar_papers = db.query(Paper).filter(Paper.id.in_(similar_ids)).all()
        # Sort papers according to the recommendation order
        id_to_paper = {paper.id: paper for paper in similar_papers}
        return [id_to_paper[pid] for pid in similar_ids if pid in id_to_paper]
    
    # Fallback to database search by topics
    paper = db.query(Paper).filter(Paper.id == paper_id).first()
    if not paper:
        return []
    
    # Parse topics
    topics = json.loads(paper.topics) if paper.topics else []
    if not topics:
        # If no topics, return recently cited papers
        return db.query(Paper).filter(Paper.id != paper_id).order_by(Paper.citations.desc()).limit(limit).all()
    
    # Find papers with similar topics
    query = db.query(Paper).filter(Paper.id != paper_id)
    for topic in topics[:3]:  # Use at most 3 topics to avoid over-filtering
        query = query.filter(Paper.topics.ilike(f"%{topic}%"))
    
    return query.limit(limit).all()

def search_papers(
    query: str, 
    db: Session, 
    topics: Optional[List[str]] = None,
    year_from: Optional[int] = None,
    year_to: Optional[int] = None,
    limit: int = 20, 
    offset: int = 0
) -> List[Paper]:
    """Search for papers using database queries"""
    # Basic search with filters
    search_query = db.query(Paper)
    
    if query:
        search_query = search_query.filter(
            Paper.title.ilike(f"%{query}%") | 
            Paper.abstract.ilike(f"%{query}%")
        )
    
    if topics:
        # This is a simplified approach - in production we would use
        # a more sophisticated method to search in the JSON array
        topic_filter = " | ".join([f"%{t}%" for t in topics])
        search_query = search_query.filter(Paper.topics.ilike(topic_filter))
        
    if year_from:
        search_query = search_query.filter(Paper.year >= year_from)
        
    if year_to:
        search_query = search_query.filter(Paper.year <= year_to)
    
    # Return results
    return search_query.order_by(Paper.citations.desc()).offset(offset).limit(limit).all()

def get_recommendations_for_user(
    user_id: str, 
    db: Session, 
    limit: int = 10
) -> List[Paper]:
    """Get personalized paper recommendations for a user"""
    # Get user
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return []
    
    # Get user's interests
    interests = json.loads(user.interests) if user.interests else []
    
    # Get user's bookmarked papers to exclude them
    bookmarks = db.query(Bookmark).filter(Bookmark.user_id == user_id).all()
    bookmarked_paper_ids = [b.paper_id for b in bookmarks]
    
    # Find papers matching user interests but not already bookmarked
    query = db.query(Paper).filter(~Paper.id.in_(bookmarked_paper_ids))
    
    if interests:
        # Create filter for papers with topics matching user interests
        for interest in interests:
            query = query.filter(Paper.topics.ilike(f"%{interest}%"))
    
    # Get recommendations
    recommendations = query.order_by(Paper.citations.desc()).limit(limit).all()
    
    # If not enough recommendations, add some generally popular papers
    if len(recommendations) < limit:
        # Get IDs of already recommended papers
        recommended_ids = [p.id for p in recommendations]
        # Add most cited papers not already included
        additional_query = db.query(Paper).filter(
            ~Paper.id.in_(bookmarked_paper_ids + recommended_ids)
        ).order_by(Paper.citations.desc()).limit(limit - len(recommendations))
        
        recommendations.extend(additional_query.all())
    
    return recommendations

def get_trending_topics(db: Session, timeframe: str = "month", limit: int = 5) -> List[Dict[str, Any]]:
    """Get trending topics based on paper activity"""
    # In a real implementation, we would calculate actual trends
    # For now, use mock data but with real topics from database
    
    # Get top topics by paper count
    topics = db.query(Paper.topics).limit(100).all()
    all_topics = []
    for t in topics:
        if t[0]:  # Check if topics field is not None
            try:
                topic_list = json.loads(t[0])
                if isinstance(topic_list, list):
                    all_topics.extend(topic_list)
            except (json.JSONDecodeError, TypeError):
                pass
    
    # Count topic occurrences
    topic_counts = {}
    for topic in all_topics:
        if topic in topic_counts:
            topic_counts[topic] += 1
        else:
            topic_counts[topic] = 1
    
    # Get top topics
    top_topics = sorted(
        [(topic, count) for topic, count in topic_counts.items()],
        key=lambda x: x[1],
        reverse=True
    )[:limit]
    
    # Generate trend data
    import random
    result = []
    for topic, count in top_topics:
        if timeframe == "week":
            trend = 0.05 + random.random() * 0.25
            papers = max(10, count // 10)
        elif timeframe == "month":
            trend = 0.1 + random.random() * 0.2
            papers = max(50, count // 2)
        else:  # year
            trend = 0.2 + random.random() * 0.45
            papers = max(200, count * 2)
        
        result.append({
            "name": topic,
            "papers": papers,
            "trend": round(trend, 2)
        })
    
    return result
