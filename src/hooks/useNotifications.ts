
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/hooks/use-toast';

/**
 * Notification type definitions
 */
export interface Notification {
  id: string | number;
  title: string;
  description: string;
  date: string;
  read: boolean;
  type: 'citation' | 'trending' | 'collaboration' | 'system';
  paperId?: string; // Reference to the related paper
  citationCount?: number; // Number of citations for citation notifications
  trendingScore?: number; // Score for trending papers (percentage increase)
}

/**
 * Mock API methods - these will be replaced with real API calls
 * when backend integration is complete
 */
const mockNotificationApi = {
  getNotifications: async (): Promise<Notification[]> => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 800));
    
    // Return mock notifications focused on citations and trending papers
    return [
      {
        id: 1,
        title: "New Citation Alert",
        description: "Your paper 'Deep Learning Advances in Natural Language Processing' was cited in a new publication by Dr. Emily Chen",
        date: "2 hours ago",
        read: false,
        type: 'citation',
        paperId: "paper-1",
        citationCount: 156
      },
      {
        id: 2,
        title: "Trending Paper Alert",
        description: "A paper in your field 'Quantum Computing: A New Era for Scientific Computation' is trending with 28% more citations this week",
        date: "1 day ago",
        read: true,
        type: 'trending',
        paperId: "paper-3",
        trendingScore: 28
      },
      {
        id: 3,
        title: "New Citation Alert",
        description: "Your paper 'The Evolution of Convolutional Neural Networks in Image Recognition' was cited in 'Advanced Vision Transformers' by Prof. Michael Brown",
        date: "3 days ago",
        read: false,
        type: 'citation',
        paperId: "paper-2",
        citationCount: 123
      },
      {
        id: 4,
        title: "Trending Paper Alert",
        description: "A paper in your field 'The Impact of AI on Healthcare: Transforming Diagnostics and Treatment' is gaining attention with 15% more downloads",
        date: "1 week ago",
        read: true,
        type: 'trending',
        paperId: "paper-5",
        trendingScore: 15
      },
      {
        id: 5,
        title: "New Citation Alert",
        description: "Your co-authored paper 'Sustainable Energy Solutions: Innovations and Challenges' received 5 new citations this month",
        date: "2 weeks ago",
        read: false,
        type: 'citation',
        paperId: "paper-4",
        citationCount: 76
      }
    ];
  },
  
  markAsRead: async (notificationId: string | number): Promise<{success: boolean}> => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 500));
    return { success: true };
  },
  
  markAllAsRead: async (): Promise<{success: boolean}> => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 700));
    return { success: true };
  }
};

/**
 * React Query hook for notification management
 * 
 * Following best practices:
 * - Consistent error handling
 * - Optimistic updates
 * - Clear cache invalidation
 * - Typed return values
 * - Loading and error states
 */
export const useNotifications = () => {
  const queryClient = useQueryClient();
  
  // Get all notifications
  const notifications = useQuery({
    queryKey: ['notifications'],
    queryFn: () => mockNotificationApi.getNotifications(),
    staleTime: 5 * 60 * 1000, // 5 minutes
    retry: 2,
    meta: {
      onError: (error: Error) => {
        toast({
          title: "Failed to load notifications",
          description: error.message || "Please try again later",
          variant: "destructive",
        });
      }
    }
  });

  // Mark a notification as read
  const markAsRead = useMutation({
    mutationFn: (notificationId: string | number) => 
      mockNotificationApi.markAsRead(notificationId),
    onMutate: async (notificationId) => {
      // Cancel any outgoing refetches
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      
      // Snapshot the previous value
      const previousNotifications = queryClient.getQueryData<Notification[]>(['notifications']);
      
      // Optimistically update the notification to be marked as read
      if (previousNotifications) {
        queryClient.setQueryData(['notifications'], 
          previousNotifications.map(notification => 
            notification.id === notificationId ? {...notification, read: true} : notification
          )
        );
      }
      
      return { previousNotifications };
    },
    onSuccess: () => {
      toast({
        title: "Notification marked as read",
        description: "This notification has been updated",
      });
    },
    onError: (error, _, context) => {
      // If the mutation fails, use the context returned from onMutate to roll back
      if (context?.previousNotifications) {
        queryClient.setQueryData(['notifications'], context.previousNotifications);
      }
      
      toast({
        title: "Failed to update notification",
        description: error instanceof Error ? error.message : "Please try again",
        variant: "destructive",
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
  });

  // Mark all notifications as read
  const markAllAsRead = useMutation({
    mutationFn: () => mockNotificationApi.markAllAsRead(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      
      const previousNotifications = queryClient.getQueryData<Notification[]>(['notifications']);
      
      // Optimistically mark all as read
      if (previousNotifications) {
        queryClient.setQueryData(['notifications'], 
          previousNotifications.map(notification => ({...notification, read: true}))
        );
      }
      
      return { previousNotifications };
    },
    onSuccess: () => {
      toast({
        title: "All notifications marked as read",
        description: "Your notifications have been updated",
      });
    },
    onError: (error, _, context) => {
      // Roll back on error
      if (context?.previousNotifications) {
        queryClient.setQueryData(['notifications'], context.previousNotifications);
      }
      
      toast({
        title: "Failed to update notifications",
        description: error instanceof Error ? error.message : "Please try again",
        variant: "destructive",
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
  });

  // Return computed values and actions
  return {
    notifications: notifications.data || [],
    isLoading: notifications.isLoading,
    isError: notifications.isError,
    error: notifications.error,
    markAsRead,
    markAllAsRead,
    unreadCount: notifications.data?.filter(n => !n.read).length || 0
  };
};
