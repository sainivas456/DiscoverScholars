import React from "react";
import { Link } from "react-router-dom";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { ResearchStation } from "@/types/api";

interface TopicStationProps {
  station: ResearchStation;
  bookmarkedIds: Set<string>;
  onToggleSave: (paperId: string) => void;
}

export const TopicStation: React.FC<TopicStationProps> = ({
  station,
  bookmarkedIds,
  onToggleSave,
}) => {
  return (
    <Card>
      <CardHeader className="pb-3 border-b flex flex-row items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold">{station.domain}</h3>
          <p className="text-xs text-muted-foreground">{station.subtitle}</p>
        </div>
        <Badge variant="secondary" className="shrink-0">
          {station.total_papers.toLocaleString()} papers
        </Badge>
      </CardHeader>
      <CardContent className="px-0 py-0">
        <div className="divide-y">
          {station.papers.map((paper) => {
            const saved = bookmarkedIds.has(paper.id) || paper.is_bookmarked;
            return (
              <div key={paper.id} className="p-5 hover:bg-muted/20 transition-colors">
                <div className="flex justify-between items-start gap-4">
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/paper/${encodeURIComponent(paper.id)}`}
                      className="hover:underline"
                    >
                      <h4 className="font-semibold mb-1 leading-snug">{paper.title}</h4>
                    </Link>
                    <p className="text-xs text-gray-700 mb-2">
                      {paper.authors.slice(0, 3).join(", ")}
                      {paper.authors.length > 3 ? " et al." : ""}
                    </p>
                    <p className="text-sm text-muted-foreground mb-2.5 line-clamp-2">
                      {paper.abstract || "No abstract available."}
                    </p>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span>Year: {paper.year}</span>
                      <span>Citations: {paper.citations.toLocaleString()}</span>
                      {paper.venue && <span className="truncate max-w-[200px]">{paper.venue}</span>}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onToggleSave(paper.id)}
                    aria-label={saved ? "Remove from bookmarks" : "Add to bookmarks"}
                    className="shrink-0"
                  >
                    {saved ? (
                      <BookmarkCheck className="h-5 w-5 text-primary" />
                    ) : (
                      <Bookmark className="h-5 w-5" />
                    )}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
      <CardFooter className="p-4 border-t bg-muted/15">
        <Link to={`/search?domain=${encodeURIComponent(station.domain)}`} className="w-full">
          <Button variant="outline" size="sm" className="w-full">
            Browse All {station.domain} Papers
          </Button>
        </Link>
      </CardFooter>
    </Card>
  );
};
