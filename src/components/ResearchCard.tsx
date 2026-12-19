import React from "react";
import { Link } from "react-router-dom";
import { Bookmark, BookmarkCheck, Sparkles } from "lucide-react";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { PaperSummary } from "@/types/api";

interface ResearchCardProps {
  paper: PaperSummary;
  isSaved?: boolean;
  onToggleSave?: (paperId: string) => void;
}

export const ResearchCard: React.FC<ResearchCardProps> = ({
  paper,
  isSaved,
  onToggleSave,
}) => {
  const saved = isSaved ?? paper.is_bookmarked;
  const abstract = paper.abstract || "No abstract available.";
  const truncatedAbstract =
    abstract.length > 280 ? `${abstract.substring(0, 280)}...` : abstract;

  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardContent className="p-6">
        <div className="flex justify-between items-start gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <Badge variant="secondary" className="text-xs">
                {paper.primary_domain}
              </Badge>
              {paper.venue && (
                <span className="text-xs text-muted-foreground truncate max-w-[260px]">
                  {paper.venue}
                </span>
              )}
              {paper.relevance_score !== null && paper.relevance_score !== undefined && (
                <Badge
                  variant="outline"
                  className="text-xs text-indigo-700 border-indigo-200 bg-indigo-50/70"
                >
                  <Sparkles className="w-3 h-3 mr-1" />
                  {Math.round(paper.relevance_score * 100)}% match
                </Badge>
              )}
            </div>

            <Link to={`/paper/${encodeURIComponent(paper.id)}`} className="hover:underline">
              <h3 className="text-lg font-semibold mb-1.5 leading-snug">{paper.title}</h3>
            </Link>

            <p className="text-sm text-gray-700 mb-3">
              {paper.authors.length > 0
                ? `${paper.authors.slice(0, 4).join(", ")}${paper.authors.length > 4 ? " et al." : ""}`
                : "Authors unavailable"}
            </p>

            <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
              {truncatedAbstract}
            </p>

            {paper.topics.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-3">
                {paper.topics.slice(0, 4).map((topic) => (
                  <Badge key={topic} variant="outline" className="text-xs font-normal">
                    {topic}
                  </Badge>
                ))}
              </div>
            )}

            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span>Year: {paper.year}</span>
              <span>Citations: {paper.citations.toLocaleString()}</span>
              {paper.pdf_url && <span className="text-green-700 font-medium">Open Access PDF</span>}
            </div>
          </div>

          {onToggleSave && (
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
          )}
        </div>
      </CardContent>
      <CardFooter className="px-6 py-3 border-t bg-muted/20">
        <Link to={`/paper/${encodeURIComponent(paper.id)}`} className="w-full">
          <Button variant="outline" size="sm" className="w-full">
            Inspect Paper Genome & Citation Network
          </Button>
        </Link>
      </CardFooter>
    </Card>
  );
};
