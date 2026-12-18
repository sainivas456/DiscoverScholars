
import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

type TopicCardProps = {
  topic: {
    id: string;
    title: string;
    icon: string;
    description: string;
  };
  selected: boolean;
  onToggle: () => void;
};

export const OnboardingTopicCard = ({ topic, selected, onToggle }: TopicCardProps) => {
  return (
    <div 
      className={cn(
        "p-4 border rounded-xl cursor-pointer transition-all duration-300",
        selected 
          ? "border-primary bg-primary/5 shadow-md" 
          : "border-gray-200 bg-white hover:shadow-md"
      )}
      onClick={onToggle}
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className="text-2xl">{topic.icon}</div>
          <h3 className="text-lg font-medium">{topic.title}</h3>
        </div>
        {selected && (
          <div className="rounded-full bg-primary p-1">
            <Check className="w-4 h-4 text-white" />
          </div>
        )}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{topic.description}</p>
    </div>
  );
};
