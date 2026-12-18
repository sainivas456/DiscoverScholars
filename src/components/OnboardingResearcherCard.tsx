
import React from 'react';
import { Check, BookOpen, Award } from 'lucide-react';
import { cn } from '@/lib/utils';

type ResearcherCardProps = {
  researcher: {
    id: string;
    name: string;
    institution: string;
    field: string;
    papers: number;
    citations: number;
  };
  selected: boolean;
  onToggle: () => void;
};

export const OnboardingResearcherCard = ({ researcher, selected, onToggle }: ResearcherCardProps) => {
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
        <div>
          <h3 className="text-lg font-medium">{researcher.name}</h3>
          <p className="text-sm text-muted-foreground">{researcher.institution}</p>
          <p className="text-sm font-medium mt-1">{researcher.field}</p>
          <div className="flex items-center gap-4 mt-2">
            <div className="flex items-center text-sm text-muted-foreground">
              <BookOpen className="w-4 h-4 mr-1" /> 
              {researcher.papers} papers
            </div>
            <div className="flex items-center text-sm text-muted-foreground">
              <Award className="w-4 h-4 mr-1" /> 
              {researcher.citations.toLocaleString()} citations
            </div>
          </div>
        </div>
        {selected && (
          <div className="rounded-full bg-primary p-1">
            <Check className="w-4 h-4 text-white" />
          </div>
        )}
      </div>
    </div>
  );
};
