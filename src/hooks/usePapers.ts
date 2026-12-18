
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { mockApi } from '@/services/mockData';
import { papersAPI, callWithFallback } from '@/services/api';
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';

export type PaperFilters = {
  query?: string;
  topics?: string[];
  yearRange?: [number, number];
  sortBy?: 'relevance' | 'date' | 'citations';
};

export const usePapers = (filters?: PaperFilters) => {
  const queryClient = useQueryClient();
  const { isAuthenticated } = useAuth();

  // Get papers based on filters
  const papers = useQuery({
    queryKey: ['papers', filters],
    queryFn: () => callWithFallback(
      () => papersAPI.getPapers(filters),
      () => mockApi.getPapers(filters)
    ),
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  // Get user's bookmarks - only fetch if authenticated
  const bookmarks = useQuery({
    queryKey: ['bookmarks'],
    queryFn: () => callWithFallback(
      () => papersAPI.getSavedPapers(),
      () => mockApi.getBookmarks()
    ),
    staleTime: 2 * 60 * 1000, // 2 minutes
    enabled: isAuthenticated, // Only run if user is authenticated
    retry: 1, // Limit retries for unauthorized users
  });

  // Add download paper mutation for better error handling
  const downloadPaper = useMutation({
    mutationFn: (paperId: string) => callWithFallback(
      () => papersAPI.downloadPaper(paperId),
      () => mockApi.downloadPaper(paperId)
    ),
    onSuccess: (result, paperId) => {
      try {
        // Create a download link
        const link = document.createElement('a');
        link.href = result.download_url;
        link.setAttribute('download', result.filename || `paper-${paperId}.pdf`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        toast({
          title: "Download started",
          description: `Paper is being downloaded to your device.`,
        });
      } catch (error) {
        console.error("Download error:", error);
        toast({
          title: "Download failed",
          description: "There was an error processing this download. Please try again later.",
          variant: "destructive",
        });
      }
    },
    onError: (error) => {
      console.error("Download error:", error);
      toast({
        title: "Download failed",
        description: "There was an error downloading this paper. Please try again later.",
        variant: "destructive",
      });
    }
  });

  // Enhanced toggleBookmark mutation that correctly handles mock papers
  const toggleBookmark = useMutation({
    mutationFn: async (paperData: string | any) => {
      // Ensure user is authenticated
      if (!isAuthenticated) {
        throw new Error("Authentication required to bookmark papers");
      }
      
      // If paperData is just a string (paperId), check if it's a mock ID
      if (typeof paperData === 'string') {
        // Check if the ID format looks like a mock ID (e.g., 'paper-1')
        if (paperData.startsWith('paper-')) {
          // For mock paper IDs, we need to get the full paper data first
          const mockPaper = await mockApi.getPaperById(paperData);
          if (mockPaper) {
            // Then save it to the backend using saveMockPaper
            return papersAPI.saveMockPaper(mockPaper);
          }
        }
        // For real paper IDs, use the regular toggle endpoint
        return callWithFallback(
          () => papersAPI.toggleBookmark(paperData),
          () => mockApi.toggleBookmark(paperData)
        );
      }
      
      // If it's an object (full paper data), we save it using saveMockPaper
      return papersAPI.saveMockPaper(paperData);
    },
    onMutate: async (paperData) => {
      if (!isAuthenticated) {
        toast({
          title: "Authentication required",
          description: "Please sign in to bookmark papers.",
          variant: "destructive",
        });
        return;
      }
      
      // Cancel any outgoing refetches
      await queryClient.cancelQueries({ queryKey: ['bookmarks'] });
      
      // Snapshot the previous value
      const previousBookmarks = queryClient.getQueryData(['bookmarks']);
      
      // Get paperId whether it's a string or object
      const paperId = typeof paperData === 'string' ? paperData : paperData.id;
      
      // Optimistically update to the new value
      queryClient.setQueryData(['bookmarks'], (old: string[] = []) => {
        return old.includes(paperId)
          ? old.filter(id => id !== paperId)
          : [...old, paperId];
      });
      
      // Return a context object with the snapshot
      return { previousBookmarks };
    },
    onSuccess: (result, paperData) => {
      // For successful backend operations, add a user notification
      const action = result.isBookmarked ? 'added to' : 'removed from';
      
      toast({
        title: `Paper ${action} bookmarks`,
        description: `The paper has been ${action} your bookmarks.`,
      });
    },
    onError: (err, paperData, context) => {
      // If the mutation fails, use the context returned from onMutate to roll back
      if (context?.previousBookmarks) {
        queryClient.setQueryData(['bookmarks'], context.previousBookmarks);
      }
      
      toast({
        title: "Failed to update bookmark",
        description: "There was an error updating your bookmarks. Please try again.",
        variant: "destructive",
      });
    },
    onSettled: () => {
      // Always refetch after error or success to make server state the source of truth
      queryClient.invalidateQueries({ queryKey: ['bookmarks'] });
      queryClient.invalidateQueries({ queryKey: ['savedPapers'] });
    },
  });

  return {
    papers,
    bookmarks,
    toggleBookmark,
    downloadPaper,
    isBookmarked: (paperId: string) => 
      bookmarks.data?.includes(paperId) || false,
    isLoading: papers.isLoading || bookmarks.isLoading,
    isError: papers.isError || bookmarks.isError,
  };
};
