
import React from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { TrendingUp, Clock, BookmarkPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ResearchCard } from '@/components/ResearchCard';

interface Paper {
  id: string;
  title: string;
  authors: string[];
  abstract: string;
  year: number;
  citations: number;
  topics?: string[];
}

interface ResearchFeedProps {
  papers: Paper[];
  savedPapers: string[];
  onToggleSave: (paperId: string) => void;
}

export const ResearchFeed = ({ papers, savedPapers, onToggleSave }: ResearchFeedProps) => {
  return (
    <section className="mb-12">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-semibold">Research Feed</h2>
        <Tabs defaultValue="trending">
          <TabsList>
            <TabsTrigger value="trending"><TrendingUp className="w-4 h-4 mr-2" /> Trending</TabsTrigger>
            <TabsTrigger value="recent"><Clock className="w-4 h-4 mr-2" /> Recent</TabsTrigger>
            <TabsTrigger value="saved"><BookmarkPlus className="w-4 h-4 mr-2" /> Saved</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      
      <div className="grid gap-6">
        {papers && papers.map((paper) => (
          <ResearchCard 
            key={paper.id}
            id={paper.id}
            title={paper.title}
            authors={paper.authors}
            abstract={paper.abstract}
            year={paper.year}
            citations={paper.citations}
            topics={paper.topics}
            isSaved={savedPapers.includes(paper.id)}
            onToggleSave={() => onToggleSave(paper.id)}
          />
        ))}
      </div>
    </section>
  );
};
