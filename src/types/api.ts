export const CANONICAL_DOMAINS = [
  "Machine Learning",
  "Natural Language Processing",
  "Computer Vision",
  "Graph Neural Networks",
  "Quantum Computing",
  "Bioinformatics",
  "Neuroscience",
  "Climate Science",
  "Robotics and Autonomous Systems",
  "Cybersecurity and Privacy",
  "Data Science and Databases",
  "Human-Computer Interaction",
  "Software Engineering",
  "Materials and Computational Physics",
  "Medicine and Health Informatics",
  "Mathematics and Statistics",
] as const;

export type CanonicalDomain = (typeof CANONICAL_DOMAINS)[number];

export interface ResearcherStats {
  citations: number;
  papers: number;
  h_index: number;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  user_type: "general" | "researcher";
  title: string | null;
  institution: string | null;
  openalex_author_id: string | null;
  stations: string[];
  focus_tags: string[];
  researcher_stats: ResearcherStats | null;
  has_completed_onboarding: boolean;
  has_selected_topics: boolean;
  join_date: string;
  saved_papers_count: number;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: UserProfile;
}

export interface PaperSummary {
  id: string;
  title: string;
  abstract: string;
  year: number;
  publication_date: string | null;
  citations: number;
  primary_domain: string;
  authors: string[];
  topics: string[];
  venue: string | null;
  doi: string | null;
  landing_url: string | null;
  pdf_url: string | null;
  is_bookmarked: boolean;
  relevance_score: number | null;
}

export interface PaperSearchResponse {
  items: PaperSummary[];
  total: number;
  limit: number;
  offset: number;
  search_mode: "hybrid_semantic" | "metadata_filter";
}

export interface SimilarPapersResponse {
  paper_id: string;
  papers: PaperSummary[];
}

export interface RecommendationResponse {
  papers: PaperSummary[];
  explanation: string;
  bookmark_signal_count: number;
  matched_topics: string[];
}

export interface ResearchStation {
  id: string;
  domain: string;
  subtitle: string;
  total_papers: number;
  papers: PaperSummary[];
}

export interface ResearchStationsResponse {
  stations: ResearchStation[];
}

export interface BookmarkToggleResponse {
  paper_id: string;
  is_bookmarked: boolean;
}

export interface DomainTopicsItem {
  domain: string;
  paper_count: number;
  top_tags: string[];
}

export interface TopicsCatalogResponse {
  domains: DomainTopicsItem[];
}

export interface GenomeAttribute {
  name: string;
  value: number;
}

export interface GenomeCategory {
  name: "Methodology" | "Applications" | "Evaluation" | "Innovation";
  score: number;
  attributes: GenomeAttribute[];
}

export interface PaperGenomeResponse {
  paper_id: string;
  categories: GenomeCategory[];
  summary: string;
  source: "local_nlp" | "llm";
  model_name: string;
  generated_at: string;
  llm_available: boolean;
  llm_provider: string;
}

export interface LandscapeNode {
  id: string;
  title: string;
  year: number;
  citations: number;
  domain: string;
  x: number;
  y: number;
  community_id: number;
  in_degree: number;
  out_degree: number;
  pagerank: number;
  in_giant_component: boolean;
}

export interface LandscapeEdge {
  source: string;
  target: string;
}

export interface CommunityStat {
  community_id: number;
  size: number;
  percentage: number;
  top_domain: string;
  top_paper_title: string | null;
}

export interface GraphMetrics {
  node_count: number;
  edge_count: number;
  modularity: number;
  avg_degree: number;
  avg_clustering: number;
  homophily: number;
  giant_component_size: number;
  communities: CommunityStat[];
  top_hubs: LandscapeNode[];
}

export interface GraphLandscapeResponse {
  nodes: LandscapeNode[];
  edges: LandscapeEdge[];
  metrics: GraphMetrics;
}

export interface EgoGraphNode {
  id: string;
  label: string;
  type: "center" | "cited" | "citing" | "author" | "coauthor";
  size: number;
  community_id: number | null;
  domain: string | null;
  year: number | null;
  citations: number | null;
  institution: string | null;
}

export interface EgoGraphLink {
  source: string;
  target: string;
  type: "cites" | "coauthored";
  weight: number;
}

export interface EgoGraphResponse {
  center_id: string;
  nodes: EgoGraphNode[];
  links: EgoGraphLink[];
  stats: Record<string, number | string>;
}

export interface DomainTrendItem {
  name: string;
  papers: number;
  recent_papers: number;
  growth_pct: number;
  citations: number;
  monthly: number[];
  yearly: number[];
}

export interface CitationGrowthPoint {
  year: number;
  papers: number;
  citations: number;
}

export interface ActivityDayPoint {
  date: string;
  count: number;
  papers: number;
  categories: string[];
}

export interface ResearchActivityResponse {
  mode: "user" | "corpus";
  timeframe: "week" | "month" | "year";
  data: ActivityDayPoint[];
}

export interface NotificationItem {
  id: number;
  type: "trending" | "station_digest" | "citation";
  title: string;
  description: string;
  paper_id: string | null;
  metrics: Record<string, number | string>;
  is_read: boolean;
  created_at: string;
}

export interface NotificationsResponse {
  items: NotificationItem[];
  unread_count: number;
}

export interface OpenAlexAuthorCandidate {
  id: string;
  name: string;
  institution: string | null;
  works_count: number;
  citations_count: number;
  h_index: number;
  top_topics: string[];
}

export interface SyncJobResponse {
  id: string;
  query: string;
  domain: string;
  status: "queued" | "running" | "completed" | "failed";
  fetched_count: number;
  inserted_count: number;
  updated_count: number;
  edges_added: number;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}
