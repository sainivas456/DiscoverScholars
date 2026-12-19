import React from "react";
import { Link } from "react-router-dom";
import { TrendingDown, TrendingUp } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { DomainTrendItem } from "@/types/api";

interface TrendingTopicsProps {
  topics: DomainTrendItem[];
  isLoading?: boolean;
}

export const TrendingTopics: React.FC<TrendingTopicsProps> = ({ topics, isLoading }) => {
  if (isLoading) {
    return (
      <div className="space-y-3 py-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (topics.length === 0) {
    return (
      <p className="text-sm text-muted-foreground py-6 text-center">
        No corpus topic data yet. Sync papers from OpenAlex to populate trends.
      </p>
    );
  }

  return (
    <div className="space-y-3 pt-2">
      {topics.slice(0, 6).map((topic) => {
        const positive = topic.growth_pct >= 0;
        const formattedGrowth = `${positive ? "+" : ""}${topic.growth_pct.toFixed(1)}%`;
        return (
          <Link
            key={topic.name}
            to={`/search?domain=${encodeURIComponent(topic.name)}`}
            className="flex items-center justify-between p-2.5 rounded-lg hover:bg-muted/60 transition-colors"
          >
            <div>
              <h4 className="font-medium text-sm">{topic.name}</h4>
              <p className="text-xs text-muted-foreground">
                {topic.papers.toLocaleString()} papers • {topic.citations.toLocaleString()} total
                citations
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${
                positive ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"
              }`}
              title="Recent 3-year volume vs prior 3-year window"
            >
              {positive ? (
                <TrendingUp className="h-3 w-3" />
              ) : (
                <TrendingDown className="h-3 w-3" />
              )}
              {formattedGrowth}
            </span>
          </Link>
        );
      })}
    </div>
  );
};
