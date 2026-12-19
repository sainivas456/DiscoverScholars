import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { analyticsAPI } from "@/services/api";

export type TimeRange = "week" | "month" | "year";
export type ActivityMode = "user" | "corpus";

export function useAnalytics() {
  const [timeRange, setTimeRange] = useState<TimeRange>("month");
  const [activityMode, setActivityMode] = useState<ActivityMode>("corpus");

  const topicTrends = useQuery({
    queryKey: ["topicTrends"],
    queryFn: () => analyticsAPI.getTopicTrends(),
    staleTime: 5 * 60_000,
  });

  const citationGrowth = useQuery({
    queryKey: ["citationGrowth"],
    queryFn: () => analyticsAPI.getCitationGrowth(10),
    staleTime: 5 * 60_000,
  });

  const researchActivity = useQuery({
    queryKey: ["researchActivity", timeRange, activityMode],
    queryFn: () => analyticsAPI.getResearchActivity(timeRange, activityMode),
    staleTime: 60_000,
  });

  return {
    topicTrends,
    citationGrowth,
    researchActivity,
    timeRange,
    setTimeRange,
    activityMode,
    setActivityMode,
    isLoading:
      topicTrends.isLoading || citationGrowth.isLoading || researchActivity.isLoading,
    isError: topicTrends.isError || citationGrowth.isError || researchActivity.isError,
  };
}
