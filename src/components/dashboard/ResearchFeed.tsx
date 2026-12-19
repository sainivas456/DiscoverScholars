import React, { useState } from "react";
import { BookmarkCheck, Clock, Sparkles, TrendingUp } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { ResearchCard } from "@/components/ResearchCard";
import type { PaperSummary, RecommendationResponse } from "@/types/api";

interface ResearchFeedProps {
  recommendations: RecommendationResponse | undefined;
  trendingPapers: PaperSummary[];
  recentPapers: PaperSummary[];
  savedPapers: PaperSummary[];
  bookmarkedIds: Set<string>;
  isLoading: boolean;
  onToggleSave: (paperId: string) => void;
}

type FeedTab = "recommended" | "trending" | "recent" | "saved";

export const ResearchFeed: React.FC<ResearchFeedProps> = ({
  recommendations,
  trendingPapers,
  recentPapers,
  savedPapers,
  bookmarkedIds,
  isLoading,
  onToggleSave,
}) => {
  const [activeTab, setActiveTab] = useState<FeedTab>("recommended");

  const activePapers: PaperSummary[] =
    activeTab === "recommended"
      ? (recommendations?.papers ?? [])
      : activeTab === "trending"
        ? trendingPapers
        : activeTab === "recent"
          ? recentPapers
          : savedPapers;

  return (
    <section className="mb-12">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-5">
        <div>
          <h2 className="text-2xl font-semibold">Research Feed</h2>
          {activeTab === "recommended" && recommendations?.explanation && (
            <p className="text-sm text-muted-foreground mt-0.5 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
              {recommendations.explanation}
            </p>
          )}
        </div>

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as FeedTab)}>
          <TabsList>
            <TabsTrigger value="recommended" className="gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> For You
            </TabsTrigger>
            <TabsTrigger value="trending" className="gap-1.5">
              <TrendingUp className="w-3.5 h-3.5" /> Trending
            </TabsTrigger>
            <TabsTrigger value="recent" className="gap-1.5">
              <Clock className="w-3.5 h-3.5" /> Recent
            </TabsTrigger>
            <TabsTrigger value="saved" className="gap-1.5">
              <BookmarkCheck className="w-3.5 h-3.5" /> Saved ({savedPapers.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {isLoading ? (
        <div className="grid gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full rounded-xl" />
          ))}
        </div>
      ) : activePapers.length === 0 ? (
        <div className="rounded-xl border bg-white p-10 text-center">
          <p className="font-medium mb-1">
            {activeTab === "saved" ? "No bookmarked papers yet" : "No papers found in this feed"}
          </p>
          <p className="text-sm text-muted-foreground">
            {activeTab === "saved"
              ? "Click the bookmark icon on any paper to save it and train your taste recommendations."
              : "Try syncing fresh papers from OpenAlex using the button in the top navigation bar."}
          </p>
        </div>
      ) : (
        <div className="grid gap-5">
          {activePapers.map((paper) => (
            <ResearchCard
              key={paper.id}
              paper={paper}
              isSaved={bookmarkedIds.has(paper.id) || paper.is_bookmarked}
              onToggleSave={onToggleSave}
            />
          ))}
        </div>
      )}
    </section>
  );
};
