from sqlalchemy import Column, ForeignKey, Integer, String, Text, Float, Boolean, DateTime, JSON
from sqlalchemy.orm import relationship
from datetime import datetime
import uuid

from app.db.database import Base

def generate_uuid():
    """Generate a random UUID string to use as ID"""
    return str(uuid.uuid4())

class User(Base):
    __tablename__ = "users"
    
    id = Column(String, primary_key=True, default=generate_uuid)
    email = Column(String, unique=True, index=True)
    name = Column(String)
    hashed_password = Column(String, nullable=True)
    title = Column(String, nullable=True)
    institution = Column(String, nullable=True)
    user_type = Column(String, nullable=True)  # "researcher", "student", "general"
    interests = Column(String, nullable=True)  # JSON string of interests
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    last_login = Column(DateTime, nullable=True)
    profile_image = Column(String, nullable=True)
    join_date = Column(DateTime, default=datetime.utcnow)
    stats = Column(String, nullable=True)  # JSON string for researcher metrics
    has_completed_onboarding = Column(Boolean, default=False)
    has_selected_topics = Column(Boolean, default=False)
    
    # Relationships
    bookmarks = relationship("Bookmark", back_populates="user")

class Paper(Base):
    __tablename__ = "papers"
    
    id = Column(String, primary_key=True)
    title = Column(String, index=True)
    abstract = Column(Text)
    authors = Column(String)  # JSON string of authors
    year = Column(Integer, index=True)
    citations = Column(Integer, default=0)
    topics = Column(String, nullable=True)  # JSON string of topics
    journal = Column(String, nullable=True)
    doi = Column(String, nullable=True, index=True)
    url = Column(String, nullable=True)
    pdf_url = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow)
    
    # Relationships
    bookmarks = relationship("Bookmark", back_populates="paper")

class Bookmark(Base):
    __tablename__ = "bookmarks"
    
    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String, ForeignKey("users.id"), index=True)
    paper_id = Column(String, ForeignKey("papers.id"), index=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    notes = Column(Text, nullable=True)
    
    # Relationships
    user = relationship("User", back_populates="bookmarks")
    paper = relationship("Paper", back_populates="bookmarks")

class Topic(Base):
    __tablename__ = "topics"
    
    id = Column(Integer, primary_key=True, autoincrement=True)  # Changed to Integer with autoincrement
    name = Column(String, unique=True, index=True)
    description = Column(Text, nullable=True)
    parent_id = Column(Integer, ForeignKey("topics.id"), nullable=True)
    popularity_score = Column(Float, default=0.0)
    paper_count = Column(Integer, default=0)
    monthly_trend = Column(String, nullable=True)  # JSON string for monthly trend data
    yearly_trend = Column(String, nullable=True)   # JSON string for yearly trend data
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow)
    
    # Self-referential relationship
    parent = relationship("Topic", remote_side=[id], backref="subtopics")
