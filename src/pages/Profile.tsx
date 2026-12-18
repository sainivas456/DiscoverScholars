
import React, { useEffect, useState } from 'react';
import { Header } from '@/components/Header';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import { PapersList } from '@/components/profile/PapersList';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { Skeleton } from '@/components/ui/skeleton';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { papersAPI, callWithFallback } from '@/services/api';
import { mockApi } from '@/services/mockData';
import { useNavigate } from 'react-router-dom';
import { toast } from '@/hooks/use-toast';

const Profile = () => {
  const navigate = useNavigate();
  const { userId, isAuthenticated, isLoading: authLoading } = useAuth();
  const [isRedirecting, setIsRedirecting] = useState(false);
  
  // Redirect to auth if not authenticated
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      setIsRedirecting(true);
      navigate('/auth');
    }
  }, [isAuthenticated, authLoading, navigate]);
  
  const { data: profile, isLoading, isError, refetchProfile } = useProfile(userId || '');

  // Get saved papers count with proper error handling
  const { data: savedPapers, refetch: refetchSavedPapers } = useQuery({
    queryKey: ['savedPapers', userId],
    queryFn: async () => callWithFallback(
      async () => await papersAPI.getSavedPapers(),
      async () => userId ? await mockApi.getSavedPapers(userId) : []
    ),
    enabled: !!userId && !!isAuthenticated,
  });

  const handleProfileUpdated = () => {
    refetchProfile();
    toast({
      title: "Profile refreshed",
      description: "Your profile has been updated with the latest information.",
    });
  };

  // Show loading state while authentication is being checked
  if (authLoading || isRedirecting) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container pt-24">
          <div className="space-y-4">
            <Skeleton className="h-[200px] w-full" />
            <Skeleton className="h-[400px] w-full" />
          </div>
        </main>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container pt-24">
          <div className="space-y-4">
            <Skeleton className="h-[200px] w-full" />
            <Skeleton className="h-[400px] w-full" />
          </div>
        </main>
      </div>
    );
  }

  if (isError || !profile) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container pt-24">
          <div className="text-center">
            <h1 className="text-2xl mb-4">Profile not found</h1>
            <p className="text-muted-foreground mb-6">
              We couldn't load your profile data. This might be a temporary issue.
            </p>
            <Button onClick={() => refetchProfile()}>Try Again</Button>
          </div>
        </main>
      </div>
    );
  }

  // Ensure we have a valid user type
  const isResearcher = profile.userType === 'researcher';
  const savedPapersCount = savedPapers?.length || profile.saved_papers_count || 0;
  
  // Generate the appropriate props based on user type
  const profileHeaderProps = {
    userId: userId || '',
    name: profile.name || 'User',
    title: profile.title || (isResearcher ? 'Researcher' : 'Science Enthusiast'),
    institution: profile.institution || 'DiscoverScholars',
    userType: profile.userType as 'researcher' | 'general',
    stats: isResearcher ? (profile.stats || { citations: 0, papers: 0, hIndex: 0 }) : undefined,
    interests: profile.interests || [],
    savedPapersCount: savedPapersCount,
    joinDate: !isResearcher ? profile.joinDate : undefined,
    onProfileUpdated: handleProfileUpdated
  };

  // Get papers list from the profile data with fallback
  const papersList = savedPapers || profile.papersList || profile.papers || [];

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container pt-24">
        <div className="grid gap-6">
          <ProfileHeader {...profileHeaderProps} />
          <PapersList 
            papers={papersList} 
            userType={profile.userType as 'researcher' | 'general'} 
          />
        </div>
      </main>
    </div>
  );
};

export default Profile;
