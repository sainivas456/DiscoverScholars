
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { mockApi } from '@/services/mockData';

// Update to include 'week' option
export type TimeRange = 'week' | 'month' | 'quarter' | 'year';

export const useAnalytics = () => {
  const [timeRange, setTimeRange] = useState<TimeRange>('month');

  const topicTrends = useQuery({
    queryKey: ['topicTrends', timeRange],
    queryFn: () => mockApi.getTopicTrends(timeRange),
  });

  const citationGrowth = useQuery({
    queryKey: ['citationGrowth'],
    queryFn: () => mockApi.getCitationGrowth(),
  });

  const researchActivity = useQuery({
    queryKey: ['researchActivity', timeRange],
    queryFn: () => mockApi.getResearchActivity(timeRange),
  });

  const changeTimeRange = (range: TimeRange) => {
    setTimeRange(range);
  };

  return {
    topicTrends,
    citationGrowth,
    researchActivity,
    timeRange,
    changeTimeRange,
    isLoading: topicTrends.isLoading || citationGrowth.isLoading || researchActivity.isLoading,
    isError: topicTrends.isError || citationGrowth.isError || researchActivity.isError,
  };
};
