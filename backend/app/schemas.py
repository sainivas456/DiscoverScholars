from typing import Optional, List, Dict, Any, Union, TypedDict
from pydantic import BaseModel, EmailStr, Field, validator, RootModel
from datetime import date, datetime
from enum import Enum

# Time Range Enum for Analytics
class TimeRange(str, Enum):
    week = "week"
    month = "month"
    quarter = "quarter"
    year = "year"

# Analytics Schema Classes
class TopicTrend(BaseModel):
    name: str
    monthly: List[int]
    yearly: List[int]

    class Config:
        json_schema_extra = {
            "example": {
                "name": "Machine Learning",
                "monthly": [120, 150, 140, 160, 190, 210],
                "yearly": [980, 1200, 1500, 2100, 2800]
            }
        }

# Fix for CitationGrowth - Use Dict with specific types instead of custom class
class CitationGrowth(RootModel):
    root: Dict[str, int]
    
    class Config:
        json_schema_extra = {
            "example": {
                "2018": 4200,
                "2019": 5100,
                "2020": 6300,
                "2021": 7500,
                "2022": 9200,
                "2023": 5600
            }
        }

class ResearchActivityData(BaseModel):
    date: str
    count: int
    value: int
    papers: int
    categories: List[str]

class ResearchActivity(BaseModel):
    data: List[ResearchActivityData]

    class Config:
        json_schema_extra = {
            "example": {
                "data": [
                    {
                        "date": "2023-05-01",
                        "count": 10,
                        "value": 10,
                        "papers": 15,
                        "categories": ["Machine Learning", "NLP"]
                    }
                ]
            }
        }

# User Update Request - Already existing schema
class UserUpdateRequest(BaseModel):
    name: Optional[str] = None
    title: Optional[str] = None
    institution: Optional[str] = None
    interests: Optional[List[str]] = None

    class Config:
        json_schema_extra = {
            "example": {
                "name": "John Doe",
                "title": "Researcher",
                "institution": "University of Science",
                "interests": ["Machine Learning", "NLP", "Data Science"]
            }
        }

# Authentication Schemas
class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str
    title: Optional[str] = None
    institution: Optional[str] = None
    user_type: str  # 'researcher' or 'general'
    interests: Optional[List[str]] = None

    class Config:
        json_schema_extra = {
            "example": {
                "name": "John Doe",
                "email": "john@example.com",
                "password": "SecurePassword123!",
                "title": "PhD Student",
                "institution": "University of Science",
                "user_type": "researcher",
                "interests": ["Machine Learning", "NLP"]
            }
        }

class Token(BaseModel):
    access_token: str
    token_type: str
    user_id: str

    class Config:
        json_schema_extra = {
            "example": {
                "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
                "token_type": "bearer",
                "user_id": "uuid-string"
            }
        }

class TokenVerify(BaseModel):
    isValid: bool
    userId: Optional[str] = None
    has_completed_onboarding: Optional[bool] = None
    has_selected_topics: Optional[bool] = None
    user_type: Optional[str] = None

    class Config:
        json_schema_extra = {
            "example": {
                "isValid": True,
                "userId": "uuid-string",
                "has_completed_onboarding": True,
                "has_selected_topics": True,
                "user_type": "researcher"
            }
        }

class UserStats(BaseModel):
    citations: int
    papers: int
    hIndex: int

class UserResponse(BaseModel):
    id: str
    name: str
    email: str
    title: Optional[str] = None
    institution: Optional[str] = None
    user_type: str
    join_date: date
    interests: List[str] = []
    stats: Optional[UserStats] = None
    has_completed_onboarding: bool
    has_selected_topics: bool

    class Config:
        json_schema_extra = {
            "example": {
                "id": "uuid-string",
                "name": "John Doe",
                "email": "john@example.com",
                "title": "PhD Student",
                "institution": "University of Science",
                "user_type": "researcher",
                "join_date": "2023-01-15",
                "interests": ["Machine Learning", "NLP"],
                "stats": {
                    "citations": 120,
                    "papers": 8,
                    "hIndex": 5
                },
                "has_completed_onboarding": True,
                "has_selected_topics": True
            }
        }

# Onboarding Schema
class OnboardingUpdate(BaseModel):
    has_completed_onboarding: bool
    has_selected_topics: bool
    selected_topics: Optional[List[str]] = None

    class Config:
        json_schema_extra = {
            "example": {
                "has_completed_onboarding": True,
                "has_selected_topics": True,
                "selected_topics": ["Machine Learning", "NLP", "Computer Vision"]
            }
        }

# Paper Schemas
class PaperFilters(BaseModel):
    query: Optional[str] = None
    topics: Optional[List[str]] = None
    year_from: Optional[int] = None
    year_to: Optional[int] = None
    sort_by: Optional[str] = "relevance"

    class Config:
        json_schema_extra = {
            "example": {
                "query": "transformer models",
                "topics": ["Deep Learning", "NLP"],
                "year_from": 2020,
                "year_to": 2023,
                "sort_by": "citations"
            }
        }

class PaperResponse(BaseModel):
    id: str
    title: str
    abstract: Optional[str] = None
    year: int
    citations: int
    authors: List[str]
    topics: Optional[List[str]] = None
    is_bookmarked: Optional[bool] = None

    class Config:
        json_schema_extra = {
            "example": {
                "id": "10.1234/paper123",
                "title": "Attention Is All You Need",
                "abstract": "We propose a new simple network architecture, the Transformer...",
                "year": 2017,
                "citations": 15000,
                "authors": ["Ashish Vaswani", "Noam Shazeer", "Niki Parmar"],
                "topics": ["Deep Learning", "NLP", "Transformers"],
                "is_bookmarked": True
            }
        }

class SimilarPapersResponse(BaseModel):
    papers: List[PaperResponse]

    class Config:
        json_schema_extra = {
            "example": {
                "papers": [
                    {
                        "id": "10.1234/paper456",
                        "title": "BERT: Pre-training of Deep Bidirectional Transformers",
                        "abstract": "We introduce a new language representation model...",
                        "year": 2018,
                        "citations": 12000,
                        "authors": ["Jacob Devlin", "Ming-Wei Chang"],
                        "topics": ["Deep Learning", "NLP", "BERT"],
                        "is_bookmarked": False
                    }
                ]
            }
        }

class BookmarkResponse(BaseModel):
    isBookmarked: bool

    class Config:
        json_schema_extra = {
            "example": {
                "isBookmarked": True
            }
        }

class RecommendationResponse(BaseModel):
    papers: List[PaperResponse]
    explanation: str

    class Config:
        json_schema_extra = {
            "example": {
                "papers": [
                    {
                        "id": "10.1234/paper789",
                        "title": "GPT-3: Language Models are Few-Shot Learners",
                        "abstract": "We demonstrate that scaling language models...",
                        "year": 2020,
                        "citations": 8000,
                        "authors": ["Tom B. Brown", "Benjamin Mann"],
                        "topics": ["Deep Learning", "NLP", "GPT"],
                        "is_bookmarked": False
                    }
                ],
                "explanation": "Based on your interest in NLP and Deep Learning"
            }
        }

# Graph Visualization Schemas
class GraphNode(BaseModel):
    id: str
    label: str
    type: str  # 'paper', 'author', 'topic'
    size: int = 10
    color: Optional[str] = None

    class Config:
        json_schema_extra = {
            "example": {
                "id": "paper-123",
                "label": "Attention Is All You Need",
                "type": "paper",
                "size": 20,
                "color": "#4285F4"
            }
        }

class GraphLink(BaseModel):
    source: str  # Node ID
    target: str  # Node ID
    value: float = 1.0  # Link strength/weight
    type: str  # 'cites', 'authored', 'has_topic', etc.

    class Config:
        json_schema_extra = {
            "example": {
                "source": "paper-123",
                "target": "paper-456",
                "value": 2.5,
                "type": "cites"
            }
        }

class GraphData(BaseModel):
    nodes: List[GraphNode]
    links: List[GraphLink]

    class Config:
        json_schema_extra = {
            "example": {
                "nodes": [
                    {
                        "id": "paper-123",
                        "label": "Attention Is All You Need",
                        "type": "paper",
                        "size": 20,
                        "color": "#4285F4"
                    },
                    {
                        "id": "author-456",
                        "label": "Ashish Vaswani",
                        "type": "author",
                        "size": 15,
                        "color": "#DB4437"
                    }
                ],
                "links": [
                    {
                        "source": "author-456",
                        "target": "paper-123",
                        "value": 1.0,
                        "type": "authored"
                    }
                ]
            }
        }
