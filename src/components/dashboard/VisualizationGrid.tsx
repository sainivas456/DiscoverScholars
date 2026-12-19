import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingTopics } from "@/components/TrendingTopics";
import { ResearchHeatmap } from "@/components/dashboard/ResearchHeatmap";
import { useAnalytics } from "@/hooks/useAnalytics";

export const VisualizationGrid: React.FC = () => {
  const {
    topicTrends,
    researchActivity,
    timeRange,
    setTimeRange,
    activityMode,
    setActivityMode,
  } = useAnalytics();

  return (
    <div className="grid md:grid-cols-2 gap-6 mb-12">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg font-medium">Research Activity Heatmap</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <ResearchHeatmap
            activity={researchActivity.data}
            timeRange={timeRange}
            onTimeRangeChange={setTimeRange}
            activityMode={activityMode}
            onActivityModeChange={setActivityMode}
            isLoading={researchActivity.isLoading}
            isError={researchActivity.isError}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg font-medium">Corpus Domain Trends</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <TrendingTopics topics={topicTrends.data ?? []} isLoading={topicTrends.isLoading} />
        </CardContent>
      </Card>
    </div>
  );
};
