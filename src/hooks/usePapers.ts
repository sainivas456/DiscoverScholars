import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { extractApiError, papersAPI, PaperSearchParams, usersAPI } from "@/services/api";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/hooks/use-toast";
import type { PaperSummary } from "@/types/api";

export type PaperFilters = PaperSearchParams;

export function useBookmarks() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const bookmarksQuery = useQuery({
    queryKey: ["bookmarks"],
    queryFn: () => usersAPI.getBookmarks(),
    enabled: isAuthenticated,
    staleTime: 60_000,
  });

  const bookmarkedIds = useMemo(
    () => new Set((bookmarksQuery.data ?? []).map((paper) => paper.id)),
    [bookmarksQuery.data]
  );

  const toggleBookmark = useMutation({
    mutationFn: (paperId: string) => papersAPI.toggleBookmark(paperId),
    onSuccess: (res) => {
      toast({
        title: res.is_bookmarked ? "Saved to bookmarks" : "Removed from bookmarks",
        description: res.is_bookmarked
          ? "Your recommendations and stations will adapt to this paper."
          : "Paper removed from your saved list.",
      });
    },
    onError: (err) => {
      toast({
        title: "Bookmark update failed",
        description: extractApiError(err),
        variant: "destructive",
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      queryClient.invalidateQueries({ queryKey: ["recommendations"] });
      queryClient.invalidateQueries({ queryKey: ["stations"] });
      queryClient.invalidateQueries({ queryKey: ["papers"] });
      queryClient.invalidateQueries({ queryKey: ["paper"] });
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      queryClient.invalidateQueries({ queryKey: ["researchActivity"] });
    },
  });

  const openPdf = useMutation({
    mutationFn: (paperId: string) => papersAPI.openPdf(paperId),
    onSuccess: (res) => {
      window.open(res.url, "_blank", "noopener,noreferrer");
      toast({
        title: res.is_pdf ? "Opening Open-Access PDF" : "Opening Publisher Source",
        description: "Opened the paper in a new tab.",
      });
      queryClient.invalidateQueries({ queryKey: ["researchActivity"] });
    },
    onError: (err) => {
      toast({
        title: "Source unavailable",
        description: extractApiError(err, "No open-access PDF or DOI link found for this paper."),
        variant: "destructive",
      });
    },
  });

  return {
    bookmarks: bookmarksQuery.data ?? ([] as PaperSummary[]),
    bookmarkedIds,
    isBookmarked: (paperId: string) => bookmarkedIds.has(paperId),
    isLoadingBookmarks: bookmarksQuery.isLoading,
    toggleBookmark,
    openPdf,
  };
}

export function usePapersSearch(filters: PaperSearchParams, enabled = true) {
  return useQuery({
    queryKey: ["papers", filters],
    queryFn: () => papersAPI.search(filters),
    enabled,
    staleTime: 60_000,
  });
}

export function useTopicsCatalog() {
  return useQuery({
    queryKey: ["topicsCatalog"],
    queryFn: () => papersAPI.getTopicsCatalog(),
    staleTime: 5 * 60_000,
  });
}

export function useResearchStations(papersPerStation = 3) {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: ["stations", papersPerStation],
    queryFn: () => papersAPI.getStations(papersPerStation),
    enabled: isAuthenticated,
    staleTime: 2 * 60_000,
  });
}

export function useRecommendations(limit = 12) {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: ["recommendations", limit],
    queryFn: () => papersAPI.getRecommendations(limit),
    enabled: isAuthenticated,
    staleTime: 2 * 60_000,
  });
}

export function useTrendingPapers(limit = 12, domain?: string) {
  return useQuery({
    queryKey: ["trendingPapers", limit, domain],
    queryFn: () => papersAPI.getTrending(limit, domain),
    staleTime: 3 * 60_000,
  });
}
