from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# --- Auth & User Schemas ---
class UserSignupRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    user_type: Literal["general", "researcher"] = "general"
    title: str | None = Field(default=None, max_length=160)
    institution: str | None = Field(default=None, max_length=255)


class UserLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ResearcherStats(BaseModel):
    citations: int = 0
    papers: int = 0
    h_index: int = 0


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    email: EmailStr
    user_type: Literal["general", "researcher"]
    title: str | None = None
    institution: str | None = None
    openalex_author_id: str | None = None
    stations: list[str] = Field(default_factory=list)
    focus_tags: list[str] = Field(default_factory=list)
    researcher_stats: ResearcherStats | None = None
    has_completed_onboarding: bool
    has_selected_topics: bool
    join_date: date
    saved_papers_count: int = 0


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserResponse


class OnboardingUpdateRequest(BaseModel):
    stations: list[str] | None = None
    focus_tags: list[str] | None = None
    has_completed_onboarding: bool
    has_selected_topics: bool


class UserUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    title: str | None = Field(default=None, max_length=160)
    institution: str | None = Field(default=None, max_length=255)
    stations: list[str] | None = None
    focus_tags: list[str] | None = None


class OpenAlexAuthorCandidate(BaseModel):
    id: str
    name: str
    institution: str | None = None
    works_count: int = 0
    citations_count: int = 0
    h_index: int = 0
    top_topics: list[str] = Field(default_factory=list)


class OpenAlexAuthorLinkRequest(BaseModel):
    openalex_author_id: str = Field(min_length=2, max_length=64)


# --- Paper & Recommendation Schemas ---
class PaperSummary(BaseModel):
    id: str
    title: str
    abstract: str
    year: int
    publication_date: date | None = None
    citations: int
    primary_domain: str
    authors: list[str] = Field(default_factory=list)
    topics: list[str] = Field(default_factory=list)
    venue: str | None = None
    doi: str | None = None
    landing_url: str | None = None
    pdf_url: str | None = None
    is_bookmarked: bool = False
    relevance_score: float | None = None


class PaperSearchResponse(BaseModel):
    items: list[PaperSummary]
    total: int
    limit: int
    offset: int
    search_mode: Literal["hybrid_semantic", "metadata_filter"]


class SimilarPapersResponse(BaseModel):
    paper_id: str
    papers: list[PaperSummary]


class RecommendationResponse(BaseModel):
    papers: list[PaperSummary]
    explanation: str
    bookmark_signal_count: int = 0
    matched_topics: list[str] = Field(default_factory=list)


class ResearchStation(BaseModel):
    id: str
    domain: str
    subtitle: str
    total_papers: int
    papers: list[PaperSummary]


class ResearchStationsResponse(BaseModel):
    stations: list[ResearchStation]


class BookmarkToggleResponse(BaseModel):
    paper_id: str
    is_bookmarked: bool


class DomainTopicsItem(BaseModel):
    domain: str
    paper_count: int
    top_tags: list[str]


class TopicsCatalogResponse(BaseModel):
    domains: list[DomainTopicsItem]


# --- Paper Genome Schemas ---
class GenomeAttribute(BaseModel):
    name: str
    value: float = Field(ge=0.0, le=1.0)


class GenomeCategory(BaseModel):
    name: Literal["Methodology", "Applications", "Evaluation", "Innovation"]
    score: float = Field(ge=0.0, le=1.0)
    attributes: list[GenomeAttribute]


class PaperGenomeResponse(BaseModel):
    paper_id: str
    categories: list[GenomeCategory]
    summary: str
    source: Literal["local_nlp", "llm"]
    model_name: str
    generated_at: datetime
    llm_available: bool = False
    llm_provider: str = "none"


# --- Graph Schemas ---
class LandscapeNode(BaseModel):
    id: str
    title: str
    year: int
    citations: int
    domain: str
    x: float
    y: float
    community_id: int
    in_degree: int
    out_degree: int
    pagerank: float
    in_giant_component: bool


class LandscapeEdge(BaseModel):
    source: str
    target: str


class CommunityStat(BaseModel):
    community_id: int
    size: int
    percentage: float
    top_domain: str
    top_paper_title: str | None = None


class GraphMetrics(BaseModel):
    node_count: int
    edge_count: int
    modularity: float
    avg_degree: float
    avg_clustering: float
    homophily: float
    giant_component_size: int
    communities: list[CommunityStat] = Field(default_factory=list)
    top_hubs: list[LandscapeNode] = Field(default_factory=list)


class GraphLandscapeResponse(BaseModel):
    nodes: list[LandscapeNode]
    edges: list[LandscapeEdge]
    metrics: GraphMetrics


class EgoGraphNode(BaseModel):
    id: str
    label: str
    type: Literal["center", "cited", "citing", "author", "coauthor"]
    size: float
    community_id: int | None = None
    domain: str | None = None
    year: int | None = None
    citations: int | None = None
    institution: str | None = None


class EgoGraphLink(BaseModel):
    source: str
    target: str
    type: Literal["cites", "coauthored"]
    weight: float = 1.0


class EgoGraphResponse(BaseModel):
    center_id: str
    nodes: list[EgoGraphNode]
    links: list[EgoGraphLink]
    stats: dict[str, int | float | str] = Field(default_factory=dict)


# --- Analytics Schemas ---
class DomainTrendItem(BaseModel):
    name: str
    papers: int
    recent_papers: int
    growth_pct: float
    citations: int
    monthly: list[int] = Field(default_factory=list)
    yearly: list[int] = Field(default_factory=list)


class CitationGrowthPoint(BaseModel):
    year: int
    papers: int
    citations: int


class ActivityDayPoint(BaseModel):
    date: str
    count: int
    papers: int
    categories: list[str] = Field(default_factory=list)


class ResearchActivityResponse(BaseModel):
    mode: Literal["user", "corpus"]
    timeframe: Literal["week", "month", "year"]
    data: list[ActivityDayPoint]


# --- Notifications Schemas ---
class NotificationItem(BaseModel):
    id: int
    type: Literal["trending", "station_digest", "citation"]
    title: str
    description: str
    paper_id: str | None = None
    metrics: dict[str, int | float | str] = Field(default_factory=dict)
    is_read: bool
    created_at: datetime


class NotificationsResponse(BaseModel):
    items: list[NotificationItem]
    unread_count: int


# --- OpenAlex Sync Schemas ---
class SyncOpenAlexRequest(BaseModel):
    query: str = Field(min_length=2, max_length=200)
    domain: str | None = None
    limit: int = Field(default=25, ge=5, le=100)


class SyncJobResponse(BaseModel):
    id: str
    query: str
    domain: str
    status: Literal["queued", "running", "completed", "failed"]
    fetched_count: int
    inserted_count: int
    updated_count: int
    edges_added: int
    error_message: str | None = None
    created_at: datetime
    completed_at: datetime | None = None
