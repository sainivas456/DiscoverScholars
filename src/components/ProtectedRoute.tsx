import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Skeleton } from "@/components/ui/skeleton";

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireOnboarding?: boolean;
  requireTopics?: boolean;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  requireOnboarding = true,
  requireTopics = true,
}) => {
  const { isAuthenticated, hasCompletedOnboarding, hasSelectedTopics, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="w-full max-w-md p-6 space-y-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-8 w-2/3 mx-auto" />
          <p className="mt-4 text-center text-muted-foreground text-sm">
            Restoring your research workspace...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/auth" state={{ from: location }} replace />;
  }

  if (requireOnboarding && !hasCompletedOnboarding && location.pathname !== "/onboarding") {
    return <Navigate to="/onboarding" replace />;
  }

  if (
    requireTopics &&
    hasCompletedOnboarding &&
    !hasSelectedTopics &&
    location.pathname !== "/topic-selection"
  ) {
    return <Navigate to="/topic-selection" replace />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;
