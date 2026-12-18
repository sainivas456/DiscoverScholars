
import React from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

interface ResearchCardProps {
  id: string;
  title: string;
  authors: string[];
  abstract: string;
  year: number;
  citations: number;
  topics?: string[];
  isSaved?: boolean;
  onToggleSave?: () => void;
}

export const ResearchCard = ({ 
  id,
  title,
  authors,
  abstract,
  year,
  citations,
  topics = [],
  isSaved = false,
  onToggleSave
}: ResearchCardProps) => {
  // Truncate abstract for display
  const truncatedAbstract = abstract.length > 280 
    ? abstract.substring(0, 280) + '...' 
    : abstract;
  
  return (
    <Card>
      <CardContent className="p-6">
        <div className="flex justify-between items-start gap-4">
          <div>
            <Link to={`/paper/${id}`} className="hover:underline">
              <h3 className="text-xl font-semibold mb-2">{title}</h3>
            </Link>
            <p className="text-sm mb-3">
              {authors.slice(0, 3).join(', ')}
              {authors.length > 3 ? ' et al.' : ''}
            </p>
            <p className="text-muted-foreground mb-4">{truncatedAbstract}</p>
            <div className="flex flex-wrap gap-2 mb-4">
              {topics.slice(0, 3).map((topic, index) => (
                <Badge key={index} variant="outline" className="text-xs">
                  {topic}
                </Badge>
              ))}
            </div>
            <div className="flex items-center text-sm text-muted-foreground">
              <span className="mr-4">Year: {year}</span>
              <span>Citations: {citations}</span>
            </div>
          </div>
          {onToggleSave && (
            <Button 
              variant="ghost" 
              size="icon"
              onClick={onToggleSave}
              aria-label={isSaved ? "Remove from bookmarks" : "Add to bookmarks"}
            >
              {isSaved ? <BookmarkCheck className="h-5 w-5" /> : <Bookmark className="h-5 w-5" />}
            </Button>
          )}
        </div>
      </CardContent>
      <CardFooter className="px-6 py-4 border-t">
        <Link to={`/paper/${id}`} className="w-full">
          <Button variant="outline" className="w-full">
            Read More
          </Button>
        </Link>
      </CardFooter>
    </Card>
  );
};
