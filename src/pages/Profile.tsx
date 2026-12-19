import React from "react";
import { Header } from "@/components/Header";
import { ProfileHeader } from "@/components/profile/ProfileHeader";
import { PapersList } from "@/components/profile/PapersList";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useProfile } from "@/hooks/useProfile";
import { useBookmarks } from "@/hooks/usePapers";

const Profile: React.FC = () => {
  const {
    profile,
    bookmarks,
    authoredPapers,
    isLoading,
    isError,
    refetchProfile,
    updateProfile,
    linkOpenAlexAuthor,
  } = useProfile();
  const { bookmarkedIds, toggleBookmark } = useBookmarks();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <main className="container pt-24 pb-12 space-y-5">
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </main>
      </div>
    );
  }

  if (isError || !profile) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <main className="container pt-24 pb-12 text-center">
          <h1 className="text-2xl font-bold mb-3">Unable to load profile</h1>
          <p className="text-muted-foreground mb-5">Please try refreshing your profile.</p>
          <Button onClick={() => refetchProfile()}>Retry</Button>
        </main>
      </div>
    );
  }

  const isResearcher = profile.user_type === "researcher";

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <main className="container pt-24 pb-16 space-y-8">
        <ProfileHeader
          profile={profile}
          savedPapersCount={bookmarks.length}
          isUpdating={updateProfile.isPending}
          isLinkingAuthor={linkOpenAlexAuthor.isPending}
          onUpdateProfile={async (payload) => {
            await updateProfile.mutateAsync(payload);
          }}
          onLinkAuthor={async (authorId) => {
            await linkOpenAlexAuthor.mutateAsync(authorId);
          }}
        />

        {isResearcher ? (
          <Tabs defaultValue="saved">
            <TabsList className="mb-4">
              <TabsTrigger value="saved">Saved Papers ({bookmarks.length})</TabsTrigger>
              <TabsTrigger value="publications">
                Linked Publications ({authoredPapers.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="saved">
              <PapersList
                title="Saved Papers"
                emptyMessage="No saved papers yet"
                papers={bookmarks}
                bookmarkedIds={bookmarkedIds}
                onToggleSave={(pid) => toggleBookmark.mutate(pid)}
              />
            </TabsContent>

            <TabsContent value="publications">
              <PapersList
                title="Authored Publications (OpenAlex)"
                emptyMessage={
                  profile.openalex_author_id
                    ? "No publications synced yet for this OpenAlex Author ID"
                    : "Link your OpenAlex Author ID above to display your real publications"
                }
                papers={authoredPapers}
                bookmarkedIds={bookmarkedIds}
                onToggleSave={(pid) => toggleBookmark.mutate(pid)}
              />
            </TabsContent>
          </Tabs>
        ) : (
          <PapersList
            title="Saved Papers"
            emptyMessage="No saved papers yet"
            papers={bookmarks}
            bookmarkedIds={bookmarkedIds}
            onToggleSave={(pid) => toggleBookmark.mutate(pid)}
          />
        )}
      </main>
    </div>
  );
};

export default Profile;
