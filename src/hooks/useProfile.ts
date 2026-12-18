
import { useQuery } from '@tanstack/react-query';
import { mockApi } from '@/services/mockData';
import { profileAPI, callWithFallback } from '@/services/api';
import { toast } from '@/hooks/use-toast';

export const useProfile = (userId: string) => {
  const profileQuery = useQuery({
    queryKey: ['profile', userId],
    queryFn: async () => callWithFallback(
      async () => await profileAPI.getUserProfile(userId),
      async () => await mockApi.getUserProfile(userId)
    ),
    enabled: !!userId,
    retry: 2,
    staleTime: 5 * 60 * 1000, // 5 minutes
    meta: {
      onError: (error: Error) => {
        console.error('Error fetching profile:', error);
        toast({
          title: 'Error loading profile',
          description: 'Unable to load profile data. Using default profile.',
          variant: 'destructive',
        });
      }
    }
  });

  // Add a new query to get papers based on user type with improved error handling
  const papersQuery = useQuery({
    queryKey: ['papers', userId, profileQuery.data?.userType],
    queryFn: async () => {
      if (!profileQuery.data) return [];
      
      try {
        // For researchers, get authored papers from all papers
        if (profileQuery.data.userType === 'researcher') {
          // Try real API with fallback to mock
          return callWithFallback(
            async () => {
              const allPapers = await profileAPI.getResearcherPapers(userId);
              return allPapers;
            },
            async () => {
              const allPapers = await mockApi.getPapers();
              // If we have paper IDs in the profile, use them to filter
              if (profileQuery.data.papers && profileQuery.data.papers.length > 0) {
                return profileQuery.data.papers
                  .map(paperId => allPapers.find(paper => paper.id === paperId))
                  .filter(paper => paper !== undefined);
              }
              // Otherwise return some default papers for the researcher
              return allPapers.slice(0, 3);
            }
          );
        }
        // For general users, get saved papers
        else if (profileQuery.data.userType === 'general') {
          return callWithFallback(
            async () => await profileAPI.getUserSavedPapers(userId),
            async () => await mockApi.getSavedPapers(userId)
          );
        }
      } catch (error) {
        console.error('Error fetching papers:', error);
        // Return empty array on error
        return [];
      }
      
      return [];
    },
    enabled: !!profileQuery.data && !profileQuery.isError,
    retry: 1,
    meta: {
      onError: (error: Error) => {
        console.error('Error fetching papers:', error);
        toast({
          title: 'Error loading papers',
          description: 'Unable to load paper data. Please try again later.',
          variant: 'destructive',
        });
      }
    }
  });

  // Create a default profile if not found
  const createDefaultProfile = () => {
    return {
      id: userId,
      name: "New User",
      email: "user@example.com",
      title: "Research Enthusiast",
      institution: "DiscoverScholars",
      userType: "general" as const,
      joinDate: new Date().toISOString().split('T')[0],
      interests: ["Machine Learning", "Data Science"],
      saved_papers_count: 0,
      papers: [],
      papersList: [] // Add this for consistency
    };
  };

  // Ensure consistent data structure regardless of source
  const data = profileQuery.isError ? createDefaultProfile() : 
    profileQuery.data ? {
      ...profileQuery.data,
      // Normalize data structure based on user type
      papers: profileQuery.data.papers || [],
      papersList: papersQuery.data || [],
      // Different user types have different data structures
      saved_papers_count: profileQuery.data.userType === 'researcher' 
        ? 0  // Researchers don't have saved papers count
        : ('savedPapers' in profileQuery.data 
            ? profileQuery.data.savedPapers?.length || 0 
            : (profileQuery.data as any).saved_papers_count || 0)
    } : null;

  return {
    data,
    isLoading: profileQuery.isLoading || (profileQuery.data && papersQuery.isLoading),
    isError: profileQuery.isError,
    refetchProfile: profileQuery.refetch,
    refetchPapers: papersQuery.refetch,
  };
};
