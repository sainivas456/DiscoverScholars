import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BookmarkCheck, Calendar, CheckCircle2, Link2, LogOut } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/useAuth";
import { EditProfileDialog } from "@/components/profile/EditProfileDialog";
import { OpenAlexAuthorDialog } from "@/components/profile/OpenAlexAuthorDialog";
import type { UserProfile } from "@/types/api";

interface ProfileHeaderProps {
  profile: UserProfile;
  savedPapersCount: number;
  isUpdating: boolean;
  isLinkingAuthor: boolean;
  onUpdateProfile: (payload: {
    name: string;
    title?: string;
    institution?: string;
    stations: string[];
    focus_tags: string[];
  }) => Promise<void>;
  onLinkAuthor: (authorId: string) => Promise<void>;
}

export const ProfileHeader: React.FC<ProfileHeaderProps> = ({
  profile,
  savedPapersCount,
  isUpdating,
  isLinkingAuthor,
  onUpdateProfile,
  onLinkAuthor,
}) => {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [editOpen, setEditOpen] = useState(false);
  const [authorOpen, setAuthorOpen] = useState(false);

  const initials = profile.name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const isResearcher = profile.user_type === "researcher";

  const handleLogout = async () => {
    await logout();
    navigate("/", { replace: true });
  };

  return (
    <>
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row items-start gap-6">
            <Avatar className="h-20 w-20 text-lg">
              <AvatarFallback className="bg-primary/10 text-primary font-semibold">
                {initials}
              </AvatarFallback>
            </Avatar>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h1 className="text-2xl font-bold">{profile.name}</h1>
                {isResearcher && (
                  <Badge variant="outline" className="flex items-center gap-1 bg-blue-50">
                    <CheckCircle2 className="h-3 w-3 text-blue-600" />
                    <span className="text-blue-700">
                      {profile.openalex_author_id
                        ? `OpenAlex Linked (${profile.openalex_author_id})`
                        : "Researcher"}
                    </span>
                  </Badge>
                )}
              </div>

              <p className="text-sm text-muted-foreground">
                {profile.title || (isResearcher ? "Academic Researcher" : "Science Enthusiast")}
                {profile.institution ? ` • ${profile.institution}` : ""}
              </p>

              <div className="flex flex-wrap gap-6 mt-4">
                {isResearcher && profile.researcher_stats && (
                  <>
                    <div>
                      <p className="font-semibold">
                        {profile.researcher_stats.citations.toLocaleString()}
                      </p>
                      <p className="text-xs text-muted-foreground">Citations</p>
                    </div>
                    <div>
                      <p className="font-semibold">
                        {profile.researcher_stats.papers.toLocaleString()}
                      </p>
                      <p className="text-xs text-muted-foreground">Works</p>
                    </div>
                    <div>
                      <p className="font-semibold">{profile.researcher_stats.h_index}</p>
                      <p className="text-xs text-muted-foreground">h-index</p>
                    </div>
                  </>
                )}

                <div className="flex items-center gap-2">
                  <BookmarkCheck className="w-4 h-4 text-primary" />
                  <span className="font-semibold">{savedPapersCount}</span>
                  <span className="text-xs text-muted-foreground">Bookmarks</span>
                </div>

                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-primary" />
                  <span className="text-xs text-muted-foreground">
                    Member since {profile.join_date}
                  </span>
                </div>
              </div>

              {profile.stations.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs font-medium text-muted-foreground mb-1.5">
                    Research Stations
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {profile.stations.map((station) => (
                      <Badge key={station} variant="default" className="text-xs font-normal">
                        {station}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {profile.focus_tags.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-medium text-muted-foreground mb-1.5">Focus Tags</p>
                  <div className="flex flex-wrap gap-1.5">
                    {profile.focus_tags.map((tag) => (
                      <Badge key={tag} variant="secondary" className="text-xs font-normal">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-row sm:flex-col gap-2 shrink-0">
              <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
                Edit Profile
              </Button>
              {isResearcher && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => setAuthorOpen(true)}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {profile.openalex_author_id ? "Change Author ID" : "Link OpenAlex Author"}
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={handleLogout} className="text-destructive">
                <LogOut className="w-4 h-4 mr-1.5" /> Sign out
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <EditProfileDialog
        profile={profile}
        open={editOpen}
        onOpenChange={setEditOpen}
        isSaving={isUpdating}
        onSave={onUpdateProfile}
      />

      <OpenAlexAuthorDialog
        open={authorOpen}
        onOpenChange={setAuthorOpen}
        defaultName={profile.name}
        isLinking={isLinkingAuthor}
        onLink={onLinkAuthor}
      />
    </>
  );
};
