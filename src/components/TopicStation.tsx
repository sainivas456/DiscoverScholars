
import React from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

interface PaperItem {
  id: string;
  title: string;
  authors: string[];
  abstract: string;
  year: number;
  citations: number;
  topics?: string[];
}

interface TopicStationProps {
  title: string;
  papers: PaperItem[];
  savedPapers: string[];
  onToggleSave: (paperId: string) => void;
}

export const TopicStation: React.FC<TopicStationProps> = ({ 
  title, 
  papers,
  savedPapers,
  onToggleSave
}) => {
  return (
    <Card>
      <CardHeader className="pb-2 border-b">
        <h3 className="text-lg font-semibold">{title}</h3>
      </CardHeader>
      <CardContent className="px-0 py-0">
        <div className="divide-y">
          {papers.map((paper) => (
            <div key={paper.id} className="p-6">
              <div className="flex justify-between items-start gap-4">
                <div>
                  <Link to={`/paper/${paper.id}`} className="hover:underline">
                    <h4 className="font-semibold mb-1">{paper.title}</h4>
                  </Link>
                  <p className="text-sm mb-2">
                    {paper.authors.slice(0, 3).join(', ')}
                    {paper.authors.length > 3 ? ' et al.' : ''}
                  </p>
                  <p className="text-sm text-muted-foreground mb-3">
                    {paper.abstract.length > 140 
                      ? paper.abstract.substring(0, 140) + '...' 
                      : paper.abstract}
                  </p>
                  <div className="flex items-center text-xs text-muted-foreground">
                    <span className="mr-3">Year: {paper.year}</span>
                    <span>Citations: {paper.citations}</span>
                  </div>
                </div>
                <Button 
                  variant="ghost" 
                  size="icon"
                  onClick={() => onToggleSave(paper.id)}
                  aria-label={savedPapers.includes(paper.id) ? "Remove from bookmarks" : "Add to bookmarks"}
                >
                  {savedPapers.includes(paper.id) ? 
                    <BookmarkCheck className="h-5 w-5" /> : 
                    <Bookmark className="h-5 w-5" />}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
      <CardFooter className="p-6 border-t">
        <Link to="/search" className="w-full">
          <Button variant="outline" className="w-full">
            Browse {title} Papers
          </Button>
        </Link>
      </CardFooter>
    </Card>
  );
};
