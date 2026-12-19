import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { extractApiError, notificationsAPI } from "@/services/api";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/hooks/use-toast";

export function useNotifications() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["notifications"],
    queryFn: () => notificationsAPI.list(),
    enabled: isAuthenticated,
    staleTime: 60_000,
  });

  const markAsRead = useMutation({
    mutationFn: (notificationId: number) => notificationsAPI.markRead(notificationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err) => {
      toast({
        title: "Failed to update notification",
        description: extractApiError(err),
        variant: "destructive",
      });
    },
  });

  const markAllAsRead = useMutation({
    mutationFn: () => notificationsAPI.markAllRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toast({
        title: "All caught up",
        description: "All research updates marked as read.",
      });
    },
    onError: (err) => {
      toast({
        title: "Failed to mark notifications read",
        description: extractApiError(err),
        variant: "destructive",
      });
    },
  });

  return {
    notifications: query.data?.items ?? [],
    unreadCount: query.data?.unread_count ?? 0,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    markAsRead,
    markAllAsRead,
  };
}
