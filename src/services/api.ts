import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import type {
  AuthTokenResponse,
  BookmarkToggleResponse,
  CitationGrowthPoint,
  DomainTrendItem,
  EgoGraphResponse,
  GraphLandscapeResponse,
  NotificationItem,
  NotificationsResponse,
  OpenAlexAuthorCandidate,
  PaperGenomeResponse,
  PaperSearchResponse,
  PaperSummary,
  RecommendationResponse,
  ResearchActivityResponse,
  ResearchStationsResponse,
  SimilarPapersResponse,
  SyncJobResponse,
  TopicsCatalogResponse,
  UserProfile,
} from "@/types/api";

const API_URL = import.meta.env.VITE_API_URL || "/api/v1";

// Access token lives strictly in memory (refresh token is HttpOnly cookie)
let accessTokenMemory: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessTokenMemory = token;
}

export function getAccessToken(): string | null {
  return accessTokenMemory;
}

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedCallback = handler;
}

export const apiClient = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 30000,
});

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessTokenMemory) {
    config.headers.Authorization = `Bearer ${accessTokenMemory}`;
  }
  return config;
});

async function attemptSilentRefresh(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = axios
      .post<AuthTokenResponse>(`${API_URL}/auth/refresh`, {}, { withCredentials: true })
      .then((res) => {
        accessTokenMemory = res.data.access_token;
        return res.data.access_token;
      })
      .catch(() => {
        accessTokenMemory = null;
        return null;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    const isAuthRoute =
      original?.url?.includes("/auth/login") ||
      original?.url?.includes("/auth/signup") ||
      original?.url?.includes("/auth/refresh");

    if (error.response?.status === 401 && original && !original._retry && !isAuthRoute) {
      original._retry = true;
      const newToken = await attemptSilentRefresh();
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(original);
      }
      if (onUnauthorizedCallback) {
        onUnauthorizedCallback();
      }
    }
    return Promise.reject(error);
  }
);

export function extractApiError(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (axios.isAxiosError(error)) {
    const detail = (error.response?.data as { detail?: unknown } | undefined)?.detail;
    if (typeof detail === "string") {
      return detail;
    }
    if (detail && typeof detail === "object" && "errors" in detail) {
      const errs = (detail as { errors?: unknown }).errors;
      if (Array.isArray(errs)) {
        return errs.map(String).join(" • ");
      }
    }
    if (error.message) {
      return error.message;
    }
  }
  if (error instanceof Error) {
    return error.message;
  }
  return fallback;
}

let bootRefreshPromise: Promise<AuthTokenResponse> | null = null;

export const authAPI = {
  signup: async (payload: {
    name: string;
    email: string;
    password: string;
    user_type: "general" | "researcher";
    title?: string;
    institution?: string;
  }): Promise<AuthTokenResponse> => {
    const { data } = await apiClient.post<AuthTokenResponse>("/auth/signup", payload);
    setAccessToken(data.access_token);
    return data;
  },

  login: async (email: string, password: string): Promise<AuthTokenResponse> => {
    const { data } = await apiClient.post<AuthTokenResponse>("/auth/login", { email, password });
    setAccessToken(data.access_token);
    return data;
  },

  refresh: async (): Promise<AuthTokenResponse> => {
    if (!bootRefreshPromise) {
      bootRefreshPromise = apiClient
        .post<AuthTokenResponse>("/auth/refresh", {})
        .then((res) => {
          setAccessToken(res.data.access_token);
          return res.data;
        })
        .finally(() => {
          bootRefreshPromise = null;
        });
    }
    return bootRefreshPromise;
  },

  logout: async (): Promise<void> => {
    try {
      await apiClient.post("/auth/logout", {});
    } finally {
      setAccessToken(null);
    }
  },

  me: async (): Promise<UserProfile> => {
    const { data } = await apiClient.get<UserProfile>("/auth/me");
    return data;
  },

  updateOnboarding: async (payload: {
    stations?: string[];
    focus_tags?: string[];
    has_completed_onboarding: boolean;
    has_selected_topics: boolean;
  }): Promise<UserProfile> => {
    const { data } = await apiClient.post<UserProfile>("/auth/onboarding", payload);
    return data;
  },
};

export const usersAPI = {
  getProfile: async (): Promise<UserProfile> => {
    const { data } = await apiClient.get<UserProfile>("/users/me");
    return data;
  },

  updateProfile: async (payload: {
    name?: string;
    title?: string;
    institution?: string;
    stations?: string[];
    focus_tags?: string[];
  }): Promise<UserProfile> => {
    const { data } = await apiClient.put<UserProfile>("/users/me", payload);
    return data;
  },

  getBookmarks: async (): Promise<PaperSummary[]> => {
    const { data } = await apiClient.get<PaperSummary[]>("/users/me/bookmarks");
    return data;
  },

  getAuthoredPapers: async (): Promise<PaperSummary[]> => {
    const { data } = await apiClient.get<PaperSummary[]>("/users/me/papers");
    return data;
  },

  searchOpenAlexAuthors: async (query: string): Promise<OpenAlexAuthorCandidate[]> => {
    const { data } = await apiClient.get<OpenAlexAuthorCandidate[]>(
      "/users/me/openalex-author/search",
      { params: { q: query } }
    );
    return data;
  },

  linkOpenAlexAuthor: async (openalexAuthorId: string): Promise<UserProfile> => {
    const { data } = await apiClient.post<UserProfile>("/users/me/openalex-author/link", {
      openalex_author_id: openalexAuthorId,
    });
    return data;
  },
};

export interface PaperSearchParams {
  query?: string;
  domains?: string[];
  tags?: string[];
  yearFrom?: number;
  yearTo?: number;
  minCitations?: number;
  sortBy?: "relevance" | "date" | "citations";
  limit?: number;
  offset?: number;
}

export const papersAPI = {
  search: async (params: PaperSearchParams = {}): Promise<PaperSearchResponse> => {
    const searchParams = new URLSearchParams();
    if (params.query?.trim()) searchParams.set("query", params.query.trim());
    params.domains?.forEach((d) => searchParams.append("domain", d));
    params.tags?.forEach((t) => searchParams.append("tag", t));
    if (params.yearFrom !== undefined) searchParams.set("year_from", String(params.yearFrom));
    if (params.yearTo !== undefined) searchParams.set("year_to", String(params.yearTo));
    if (params.minCitations !== undefined && params.minCitations > 0) {
      searchParams.set("min_citations", String(params.minCitations));
    }
    if (params.sortBy) searchParams.set("sort_by", params.sortBy);
    if (params.limit !== undefined) searchParams.set("limit", String(params.limit));
    if (params.offset !== undefined) searchParams.set("offset", String(params.offset));

    const { data } = await apiClient.get<PaperSearchResponse>(`/papers?${searchParams.toString()}`);
    return data;
  },

  getTopicsCatalog: async (): Promise<TopicsCatalogResponse> => {
    const { data } = await apiClient.get<TopicsCatalogResponse>("/papers/topics");
    return data;
  },

  getTrending: async (limit = 12, domain?: string): Promise<PaperSummary[]> => {
    const { data } = await apiClient.get<PaperSummary[]>("/papers/trending", {
      params: { limit, ...(domain ? { domain } : {}) },
    });
    return data;
  },

  getRecommendations: async (limit = 12): Promise<RecommendationResponse> => {
    const { data } = await apiClient.get<RecommendationResponse>("/papers/recommend", {
      params: { limit },
    });
    return data;
  },

  getStations: async (papersPerStation = 3): Promise<ResearchStationsResponse> => {
    const { data } = await apiClient.get<ResearchStationsResponse>("/papers/stations", {
      params: { papers_per_station: papersPerStation },
    });
    return data;
  },

  getById: async (paperId: string): Promise<PaperSummary> => {
    const { data } = await apiClient.get<PaperSummary>(`/papers/${encodeURIComponent(paperId)}`);
    return data;
  },

  getSimilar: async (paperId: string, limit = 6): Promise<SimilarPapersResponse> => {
    const { data } = await apiClient.get<SimilarPapersResponse>(
      `/papers/${encodeURIComponent(paperId)}/similar`,
      { params: { limit } }
    );
    return data;
  },

  toggleBookmark: async (paperId: string): Promise<BookmarkToggleResponse> => {
    const { data } = await apiClient.post<BookmarkToggleResponse>(
      `/papers/${encodeURIComponent(paperId)}/bookmark`
    );
    return data;
  },

  openPdf: async (paperId: string): Promise<{ paper_id: string; url: string; is_pdf: boolean }> => {
    const { data } = await apiClient.post<{ paper_id: string; url: string; is_pdf: boolean }>(
      `/papers/${encodeURIComponent(paperId)}/events/pdf-open`
    );
    return data;
  },

  getGenome: async (paperId: string): Promise<PaperGenomeResponse> => {
    const { data } = await apiClient.get<PaperGenomeResponse>(
      `/papers/${encodeURIComponent(paperId)}/genome`
    );
    return data;
  },

  enhanceGenome: async (paperId: string): Promise<PaperGenomeResponse> => {
    const { data } = await apiClient.post<PaperGenomeResponse>(
      `/papers/${encodeURIComponent(paperId)}/genome/enhance`
    );
    return data;
  },
};

export const graphAPI = {
  getLandscape: async (params?: {
    min_degree?: number;
    min_citations?: number;
    giant_component_only?: boolean;
    domain?: string;
    community_id?: number;
    max_nodes?: number;
  }): Promise<GraphLandscapeResponse> => {
    const { data } = await apiClient.get<GraphLandscapeResponse>("/graph/landscape", { params });
    return data;
  },

  getPaperCitations: async (paperId: string, depth: 1 | 2 = 1): Promise<EgoGraphResponse> => {
    const { data } = await apiClient.get<EgoGraphResponse>(
      `/graph/paper/${encodeURIComponent(paperId)}/citations`,
      { params: { depth } }
    );
    return data;
  },

  getPaperCoauthors: async (paperId: string): Promise<EgoGraphResponse> => {
    const { data } = await apiClient.get<EgoGraphResponse>(
      `/graph/paper/${encodeURIComponent(paperId)}/coauthors`
    );
    return data;
  },
};

export const analyticsAPI = {
  getTopicTrends: async (): Promise<DomainTrendItem[]> => {
    const { data } = await apiClient.get<DomainTrendItem[]>("/analytics/topic-trends");
    return data;
  },

  getCitationGrowth: async (years = 10): Promise<CitationGrowthPoint[]> => {
    const { data } = await apiClient.get<CitationGrowthPoint[]>("/analytics/citation-growth", {
      params: { years },
    });
    return data;
  },

  getResearchActivity: async (
    timeframe: "week" | "month" | "year",
    mode: "user" | "corpus" = "user"
  ): Promise<ResearchActivityResponse> => {
    const { data } = await apiClient.get<ResearchActivityResponse>("/analytics/research-activity", {
      params: { timeframe, mode },
    });
    return data;
  },
};

export const notificationsAPI = {
  list: async (): Promise<NotificationsResponse> => {
    const { data } = await apiClient.get<NotificationsResponse>("/notifications");
    return data;
  },

  markRead: async (notificationId: number): Promise<NotificationItem> => {
    const { data } = await apiClient.patch<NotificationItem>(
      `/notifications/${notificationId}/read`
    );
    return data;
  },

  markAllRead: async (): Promise<{ updated: number }> => {
    const { data } = await apiClient.patch<{ updated: number }>("/notifications/read-all");
    return data;
  },
};

export const syncAPI = {
  triggerOpenAlex: async (payload: {
    query: string;
    domain?: string;
    limit?: number;
  }): Promise<SyncJobResponse> => {
    const { data } = await apiClient.post<SyncJobResponse>("/sync/openalex", payload);
    return data;
  },

  getJob: async (jobId: string): Promise<SyncJobResponse> => {
    const { data } = await apiClient.get<SyncJobResponse>(`/sync/jobs/${encodeURIComponent(jobId)}`);
    return data;
  },

  listJobs: async (): Promise<SyncJobResponse[]> => {
    const { data } = await apiClient.get<SyncJobResponse[]>("/sync/jobs");
    return data;
  },
};
