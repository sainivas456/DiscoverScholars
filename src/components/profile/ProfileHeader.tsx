
import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { BookmarkCheck, Calendar, LogOut, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { EditProfileDialog } from './EditProfileDialog';

interface ProfileStats {
  citations: number;
  papers: number;
  hIndex: number;
}

interface ProfileHeaderProps {
  name: string;
  title: string;
  institution: string;
  userType: 'researcher' | 'general';
  stats?: ProfileStats;
  interests?: string[];
  savedPapersCount?: number;
  joinDate?: string;
  userId: string;
  onProfileUpdated: () => void;
}

export const ProfileHeader = ({ 
  name, 
  title, 
  institution, 
  userType,
  stats,
  interests = [],
  savedPapersCount = 0,
  joinDate,
  userId,
  onProfileUpdated
}: ProfileHeaderProps) => {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  
  const handleLogout = () => {
    logout();
    // Navigation is handled by logout function
  };
  
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-start gap-6">
          <Avatar className="h-24 w-24">
            <AvatarImage src="" />
            <AvatarFallback>{name.split(' ').map(n => n[0]).join('')}</AvatarFallback>
          </Avatar>
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <h1 className="text-2xl font-bold">{name}</h1>
              {userType === 'researcher' && (
                <Badge variant="outline" className="flex items-center gap-1 bg-blue-50">
                  <CheckCircle2 className="h-3 w-3 text-blue-500" />
                  <span className="text-blue-700">Verified Researcher</span>
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground">{title}</p>
            <p className="text-muted-foreground">{institution}</p>
            
            {userType === 'researcher' && stats && (
              <div className="flex gap-6 mt-4">
                <div>
                  <p className="font-semibold">{stats.citations}</p>
                  <p className="text-sm text-muted-foreground">Citations</p>
                </div>
                <div>
                  <p className="font-semibold">{stats.papers}</p>
                  <p className="text-sm text-muted-foreground">Papers</p>
                </div>
                <div>
                  <p className="font-semibold">{stats.hIndex}</p>
                  <p className="text-sm text-muted-foreground">h-index</p>
                </div>
                <div>
                  <p className="font-semibold">{savedPapersCount}</p>
                  <p className="text-sm text-muted-foreground">Bookmarks</p>
                </div>
              </div>
            )}
            
            {userType === 'general' && (
              <div className="flex gap-6 mt-4">
                <div className="flex items-center gap-2">
                  <BookmarkCheck className="w-4 h-4 text-primary" />
                  <p className="font-semibold">{savedPapersCount}</p>
                  <p className="text-sm text-muted-foreground">Bookmarks</p>
                </div>
                {joinDate && (
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-primary" />
                    <p className="text-sm text-muted-foreground">Member since {joinDate}</p>
                  </div>
                )}
              </div>
            )}
            
            {interests && interests.length > 0 && (
              <div className="mt-3">
                <div className="flex flex-wrap gap-1">
                  {interests.map(interest => (
                    <Badge key={interest} variant="secondary" className="text-xs">
                      {interest}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-col space-y-2">
            <Button variant="outline" onClick={handleLogout}>
              <LogOut className="w-4 h-4 mr-2" /> Logout
            </Button>
            
            <EditProfileDialog
              userId={userId}
              userData={{ name, title, institution, interests }}
              trigger={<Button variant="outline">Edit Profile</Button>}
              open={isEditDialogOpen}
              onOpenChange={setIsEditDialogOpen}
              onProfileUpdated={onProfileUpdated}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
