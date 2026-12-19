import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarRange, TrendingUp } from "lucide-react";
import { ResearchCard } from "@/components/ResearchCard";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PaperSummary } from "@/types/api";

interface PapersListProps {
  title: string;
  emptyMessage: string;
  papers: PaperSummary[];
  bookmarkedIds: Set<string>;
  onToggleSave: (paperId: string) => void;
}

export const PapersList: React.FC<PapersListProps> = ({
  title,
  emptyMessage,
  papers,
  bookmarkedIds,
  onToggleSave,
}) => {
  const [sortBy, setSortBy] = useState<"newest" | "citations" | "impact">("newest");
  const [filterType, setFilterType] = useState<"all" | "recent" | "open_access">("all");

  const filteredAndSorted = useMemo(() => {
    const cutoffYear = new Date().getFullYear() - 3;
    const filtered = papers.filter((paper) => {
      if (filterType === "recent") return paper.year >= cutoffYear;
      if (filterType === "open_access") return Boolean(paper.pdf_url);
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "newest") return b.year - a.year || b.citations - a.citations;
      if (sortBy === "citations") return b.citations - a.citations;
      const scoreB = Math.log1p(b.citations) * 10 + (b.year - 2000);
      const scoreA = Math.log1p(a.citations) * 10 + (a.year - 2000);
      return scoreB - scoreA;
    });
  }, [papers, filterType, sortBy]);

  return (
    <section>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-5">
        <h2 className="text-xl font-semibold">
          {title} ({filteredAndSorted.length})
        </h2>

        <div className="flex flex-wrap gap-2">
          <Select
            value={filterType}
            onValueChange={(v) => setFilterType(v as "all" | "recent" | "open_access")}
          >
            <SelectTrigger className="w-[155px] h-8 text-xs">
              <SelectValue placeholder="Filter" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Papers</SelectItem>
              <SelectItem value="recent">
                <span className="flex items-center gap-1.5">
                  <CalendarRange className="w-3.5 h-3.5" /> Recent (3 yrs)
                </span>
              </SelectItem>
              <SelectItem value="open_access">Open-Access PDF</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={sortBy}
            onValueChange={(v) => setSortBy(v as "newest" | "citations" | "impact")}
          >
            <SelectTrigger className="w-[140px] h-8 text-xs">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest First</SelectItem>
              <SelectItem value="citations">Most Cited</SelectItem>
              <SelectItem value="impact">
                <span className="flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" /> Impact Score
                </span>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {filteredAndSorted.length > 0 ? (
        <div className="space-y-4">
          {filteredAndSorted.map((paper) => (
            <ResearchCard
              key={paper.id}
              paper={paper}
              isSaved={bookmarkedIds.has(paper.id) || paper.is_bookmarked}
              onToggleSave={onToggleSave}
            />
          ))}
        </div>
      ) : (
        <div className="text-center py-10 border rounded-lg bg-white">
          <h3 className="text-base font-medium mb-1">{emptyMessage}</h3>
          <p className="text-sm text-muted-foreground mb-4">
            {filterType !== "all"
              ? "Try clearing the active filter."
              : "Explore papers via Semantic Search and bookmark the ones you want to track."}
          </p>
          {filterType !== "all" ? (
            <Button variant="outline" size="sm" onClick={() => setFilterType("all")}>
              Reset Filter
            </Button>
          ) : (
            <Link to="/search">
              <Button variant="outline" size="sm">
                Browse Papers
              </Button>
            </Link>
          )}
        </div>
      )}
    </section>
  );
};
