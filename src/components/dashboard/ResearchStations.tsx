
import React from 'react';
import { Button } from '@/components/ui/button';
import { TopicStation } from '@/components/TopicStation';

interface PaperItem {
  id: string;
  title: string;
  authors: string[];
  abstract: string;
  year: number;
  citations: number;
  topics?: string[];
}

type Station = {
  id: string;
  title: string;
  papers: PaperItem[]; // Using the correct interface that requires id
};

interface ResearchStationsProps {
  stations: Station[];
  savedPapers: string[];
  onToggleSave: (paperId: string) => void;
}

export const ResearchStations = ({ stations, savedPapers, onToggleSave }: ResearchStationsProps) => {
  return (
    <section className="mb-12">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-semibold">Your Research Stations</h2>
        <Button variant="outline" size="sm">View All</Button>
      </div>
      
      <div className="grid gap-8">
        {stations.map(station => (
          <TopicStation 
            key={station.id} 
            title={station.title} 
            papers={station.papers}
            savedPapers={savedPapers}
            onToggleSave={onToggleSave}
          />
        ))}
      </div>
    </section>
  );
};
