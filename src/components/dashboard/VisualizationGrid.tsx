
import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { TrendingTopics } from '@/components/TrendingTopics';
import { ResearchHeatmap } from '@/components/dashboard/ResearchHeatmap';

interface VisualizationGridProps {
  trendingTopics: {
    name: string;
    growth: string;
    papers: number;
  }[];
}

export const VisualizationGrid = ({ trendingTopics }: VisualizationGridProps) => {
  return (
    <div className="grid md:grid-cols-2 gap-6 mb-12">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg font-medium">Activity Overview</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <ResearchHeatmap />
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg font-medium">Trending Topics</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <TrendingTopics topics={trendingTopics} />
        </CardContent>
      </Card>
    </div>
  );
};
