import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { extractApiError, usersAPI } from "@/services/api";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/hooks/use-toast";

export function useProfile() {
  const { isAuthenticated, setUser } = useAuth();
  const queryClient = useQueryClient();

  const profileQuery = useQuery({
    queryKey: ["profile"],
    queryFn: () => usersAPI.getProfile(),
    enabled: isAuthenticated,
    staleTime: 60_000,
  });

  const bookmarksQuery = useQuery({
    queryKey: ["bookmarks"],
    queryFn: () => usersAPI.getBookmarks(),
    enabled: isAuthenticated,
    staleTime: 60_000,
  });

  const authoredPapersQuery = useQuery({
    queryKey: ["authoredPapers", profileQuery.data?.openalex_author_id],
    queryFn: () => usersAPI.getAuthoredPapers(),
    enabled: isAuthenticated && Boolean(profileQuery.data?.openalex_author_id),
    staleTime: 2 * 60_000,
  });

  const updateProfile = useMutation({
    mutationFn: (payload: {
      name?: string;
      title?: string;
      institution?: string;
      stations?: string[];
      focus_tags?: string[];
    }) => usersAPI.updateProfile(payload),
    onSuccess: (updated) => {
      setUser(updated);
      queryClient.setQueryData(["profile"], updated);
      queryClient.invalidateQueries({ queryKey: ["stations"] });
      queryClient.invalidateQueries({ queryKey: ["recommendations"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toast({
        title: "Profile updated",
        description: "Your research stations and focus tags have been saved.",
      });
    },
    onError: (err) => {
      toast({
        title: "Profile update failed",
        description: extractApiError(err),
        variant: "destructive",
      });
    },
  });

  const linkOpenAlexAuthor = useMutation({
    mutationFn: (authorId: string) => usersAPI.linkOpenAlexAuthor(authorId),
    onSuccess: (updated) => {
      setUser(updated);
      queryClient.setQueryData(["profile"], updated);
      queryClient.invalidateQueries({ queryKey: ["authoredPapers"] });
      toast({
        title: "OpenAlex Author Linked",
        description: "Synced your real citation stats and publications from OpenAlex.",
      });
    },
    onError: (err) => {
      toast({
        title: "Author link failed",
        description: extractApiError(err),
        variant: "destructive",
      });
    },
  });

  return {
    profile: profileQuery.data ?? null,
    bookmarks: bookmarksQuery.data ?? [],
    authoredPapers: authoredPapersQuery.data ?? [],
    isLoading: profileQuery.isLoading || bookmarksQuery.isLoading,
    isError: profileQuery.isError,
    refetchProfile: profileQuery.refetch,
    updateProfile,
    linkOpenAlexAuthor,
  };
}
