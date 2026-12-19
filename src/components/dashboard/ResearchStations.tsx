import React from "react";
import { Link } from "react-router-dom";
import { Compass, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TopicStation } from "@/components/TopicStation";
import type { ResearchStation } from "@/types/api";

interface ResearchStationsProps {
  stations: ResearchStation[];
  isLoading: boolean;
  bookmarkedIds: Set<string>;
  onToggleSave: (paperId: string) => void;
}

export const ResearchStations: React.FC<ResearchStationsProps> = ({
  stations,
  isLoading,
  bookmarkedIds,
  onToggleSave,
}) => {
  return (
    <section className="mb-12">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <div>
          <h2 className="text-2xl font-semibold">Your Research Stations</h2>
          <p className="text-sm text-muted-foreground">
            Personalized domain mixes continuously ranked by your focus tags and bookmarks.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/explore">
            <Button variant="outline" size="sm" className="gap-1.5">
              <Compass className="w-4 h-4" /> Global Citation Map
            </Button>
          </Link>
          <Link to="/profile">
            <Button variant="outline" size="sm" className="gap-1.5">
              <SlidersHorizontal className="w-4 h-4" /> Edit Stations
            </Button>
          </Link>
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-6">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-64 w-full rounded-xl" />
          ))}
        </div>
      ) : stations.length === 0 ? (
        <div className="rounded-xl border bg-white p-8 text-center">
          <p className="font-medium mb-1">No stations populated yet</p>
          <p className="text-sm text-muted-foreground mb-4">
            Choose research domains in your profile or sync papers from OpenAlex.
          </p>
          <Link to="/profile">
            <Button size="sm">Manage Stations</Button>
          </Link>
        </div>
      ) : (
        <div className="grid gap-6">
          {stations.map((station) => (
            <TopicStation
              key={station.id}
              station={station}
              bookmarkedIds={bookmarkedIds}
              onToggleSave={onToggleSave}
            />
          ))}
        </div>
      )}
    </section>
  );
};
