
import { TrendingUp } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type Topic = {
  name: string;
  growth: string;
  papers: number;
};

type TrendingTopicsProps = {
  topics: Topic[];
};

export const TrendingTopics = ({ topics }: TrendingTopicsProps) => {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5" />
          Trending Research Topics
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {topics.map((topic) => (
            <div key={topic.name} className="flex items-center justify-between">
              <div>
                <h4 className="font-medium">{topic.name}</h4>
                <p className="text-sm text-muted-foreground">
                  {topic.papers} papers published
                </p>
              </div>
              <span className="text-green-600 text-sm font-medium">
                {topic.growth}
              </span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};
