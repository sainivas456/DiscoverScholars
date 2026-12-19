import React from "react";
import { useNavigate } from "react-router-dom";
import { Header } from "@/components/Header";
import { SearchPapers } from "@/components/SearchPapers";
import { ResearchStations } from "@/components/dashboard/ResearchStations";
import { VisualizationGrid } from "@/components/dashboard/VisualizationGrid";
import { ResearchFeed } from "@/components/dashboard/ResearchFeed";
import {
  useBookmarks,
  usePapersSearch,
  useRecommendations,
  useResearchStations,
  useTrendingPapers,
} from "@/hooks/usePapers";

const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { bookmarks, bookmarkedIds, toggleBookmark } = useBookmarks();
  const stationsQuery = useResearchStations(3);
  const recsQuery = useRecommendations(10);
  const trendingQuery = useTrendingPapers(10);
  const recentQuery = usePapersSearch({ sortBy: "date", limit: 10 });

  const handleSearch = (query: string) => {
    if (query.trim()) {
      navigate(`/search?q=${encodeURIComponent(query.trim())}`);
    }
  };

  const handleToggleSave = (paperId: string) => {
    toggleBookmark.mutate(paperId);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <main className="container pt-24 pb-16">
        <div className="mb-8">
          <SearchPapers
            onSearch={handleSearch}
            placeholder="Semantic search across papers, concepts, and abstracts..."
          />
        </div>

        <ResearchStations
          stations={stationsQuery.data?.stations ?? []}
          isLoading={stationsQuery.isLoading}
          bookmarkedIds={bookmarkedIds}
          onToggleSave={handleToggleSave}
        />

        <VisualizationGrid />

        <ResearchFeed
          recommendations={recsQuery.data}
          trendingPapers={trendingQuery.data ?? []}
          recentPapers={recentQuery.data?.items ?? []}
          savedPapers={bookmarks}
          bookmarkedIds={bookmarkedIds}
          isLoading={recsQuery.isLoading || trendingQuery.isLoading}
          onToggleSave={handleToggleSave}
        />
      </main>
    </div>
  );
};

export default Dashboard;
