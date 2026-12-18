
import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Skeleton } from '@/components/ui/skeleton';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireOnboarding?: boolean;
  requireTopics?: boolean;
}

/**
 * ProtectedRoute component handles authentication and onboarding flow redirects.
 * It ensures users complete the required steps before accessing protected content.
 * 
 * Flow:
 * 1. Checks if user is authenticated, redirects to / if not
 * 2. If requireOnboarding=true, checks if onboarding is completed
 * 3. If requireTopics=true, checks if topic selection is completed
 * 4. Otherwise renders the children components
 */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ 
  children, 
  requireOnboarding = true, 
  requireTopics = true 
}) => {
  const { 
    isAuthenticated, 
    hasCompletedOnboarding,
    hasSelectedTopics, 
    isLoading, 
    verifyToken 
  } = useAuth();
  
  const location = useLocation();
  
  // Log current auth state for debugging
  console.log('ProtectedRoute check:', {
    path: location.pathname,
    isAuthenticated,
    hasCompletedOnboarding,
    hasSelectedTopics,
    requireOnboarding,
    requireTopics,
    timestamp: new Date().toISOString()
  });

  // Verify token only when the route changes to avoid loops
  useEffect(() => {
    const token = localStorage.getItem('auth_token');
    if (token) {
      verifyToken();
    }
    // Only run on location changes to avoid loops
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // If still checking auth status, show loading with skeleton UI
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-full max-w-md p-6 space-y-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-8 w-2/3 mx-auto" />
          <div className="mt-4 text-center text-muted-foreground text-sm">
            Loading your profile...
          </div>
        </div>
      </div>
    );
  }

  // GATE 1: Authentication - If not authenticated, redirect to home page
  if (!isAuthenticated) {
    console.log('User not authenticated, redirecting to home page');
    return <Navigate to="/" state={{ from: location }} replace />;
  }

  // GATE 2: Onboarding - If onboarding is required but not completed
  if (requireOnboarding && !hasCompletedOnboarding) {
    // Don't redirect if we're already at the onboarding page
    if (location.pathname !== '/onboarding') {
      console.log('Onboarding not completed, redirecting to /onboarding');
      return <Navigate to="/onboarding" replace />;
    }
  }

  // GATE 3: Topic Selection - If topic selection is required but not completed
  // Only check if onboarding is completed to maintain proper flow
  if (requireTopics && hasCompletedOnboarding && !hasSelectedTopics) {
    // Don't redirect if we're already at the topic selection page
    if (location.pathname !== '/topic-selection') {
      console.log('Topics not selected, redirecting to /topic-selection');
      return <Navigate to="/topic-selection" replace />;
    }
  }

  // All gates passed - render the protected content
  return <>{children}</>;
};

export default ProtectedRoute;
