
import React, { useState } from 'react';
import { ResearchCard } from '@/components/ResearchCard';
import { Button } from '@/components/ui/button';
import { BookmarkCheck, CalendarRange, TrendingUp } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface Publication {
  id: string;
  title: string;
  authors: string[];
  abstract: string;
  year: number;
  citations: number;
  topics?: string[];
}

interface PapersListProps {
  papers: Publication[];
  userType: 'researcher' | 'general';
}

export const PapersList = ({ papers, userType }: PapersListProps) => {
  const [sortBy, setSortBy] = useState<'newest' | 'citations' | 'relevance'>('newest');
  const [filterType, setFilterType] = useState<'all' | 'saved' | 'recent'>('all');
  
  // Sort papers based on selected criteria
  const sortedPapers = [...papers].sort((a, b) => {
    if (sortBy === 'newest') return b.year - a.year;
    if (sortBy === 'citations') return b.citations - a.citations;
    // For relevance, we'd use a more complex calculation in a real app
    // For now, use a combination of citations and recency
    return (b.citations * 0.7) + (b.year * 0.3) - ((a.citations * 0.7) + (a.year * 0.3));
  });
  
  // Get unique topics from all papers for potential filtering
  const allTopics = Array.from(
    new Set(papers.flatMap(pub => pub.topics || []))
  );

  const getTitle = () => {
    return userType === 'researcher' ? 'Publications' : 'Saved Papers';
  };

  const getEmptyMessage = () => {
    return userType === 'researcher' 
      ? 'No publications found' 
      : 'No saved papers found';
  };

  return (
    <section>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6">
        <h2 className="text-xl font-semibold">{getTitle()}</h2>
        
        <div className="flex flex-wrap gap-3 mt-3 sm:mt-0">
          <div className="flex items-center space-x-1">
            <Select value={filterType} onValueChange={(value: 'all' | 'saved' | 'recent') => setFilterType(value)}>
              <SelectTrigger className="w-[130px] h-8 text-xs">
                <SelectValue placeholder="Filter by" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Papers</SelectItem>
                <SelectItem value="saved">
                  <div className="flex items-center">
                    <BookmarkCheck className="w-3.5 h-3.5 mr-1.5" />
                    <span>Saved</span>
                  </div>
                </SelectItem>
                <SelectItem value="recent">
                  <div className="flex items-center">
                    <CalendarRange className="w-3.5 h-3.5 mr-1.5" />
                    <span>Recent</span>
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          
          <div className="flex items-center space-x-1">
            <Select value={sortBy} onValueChange={(value: 'newest' | 'citations' | 'relevance') => setSortBy(value)}>
              <SelectTrigger className="w-[130px] h-8 text-xs">
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Newest First</SelectItem>
                <SelectItem value="citations">Most Cited</SelectItem>
                <SelectItem value="relevance">
                  <div className="flex items-center">
                    <TrendingUp className="w-3.5 h-3.5 mr-1.5" />
                    <span>Relevance</span>
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
      
      {sortedPapers.length > 0 ? (
        <div className="space-y-4">
          {sortedPapers.map((paper) => (
            <ResearchCard key={paper.id} {...paper} />
          ))}
        </div>
      ) : (
        <div className="text-center py-8 border rounded-lg bg-gray-50">
          <h3 className="text-lg font-medium mb-2">{getEmptyMessage()}</h3>
          <p className="text-muted-foreground mb-4">
            {userType === 'researcher' 
              ? 'The selected filters didn\'t match any publications.' 
              : 'You haven\'t saved any papers yet.'}
          </p>
          <Button variant="outline" onClick={() => setFilterType('all')}>
            {userType === 'researcher' ? 'Clear filters' : 'Browse papers'}
          </Button>
        </div>
      )}
      
      {sortedPapers.length > 0 && sortedPapers.length < papers.length && (
        <div className="mt-6 text-center">
          <Button variant="outline">
            Show more {userType === 'researcher' ? 'publications' : 'papers'} ({papers.length - sortedPapers.length} remaining)
          </Button>
        </div>
      )}
    </section>
  );
};
