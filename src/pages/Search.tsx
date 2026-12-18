
import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Header } from '@/components/Header';
import { SearchPapers } from '@/components/SearchPapers';
import { ResearchCard } from '@/components/ResearchCard';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@/components/ui/select';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Checkbox } from '@/components/ui/checkbox';
import { usePapers, PaperFilters } from '@/hooks/usePapers';
import { Slider } from '@/components/ui/slider';

const CURRENT_YEAR = new Date().getFullYear();
const MIN_YEAR = 2000;

const Search = () => {
  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);
  const initialQuery = queryParams.get('q') || "";

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [filters, setFilters] = useState<PaperFilters>({
    query: initialQuery,
    topics: [],
    yearRange: [MIN_YEAR, CURRENT_YEAR],
    sortBy: 'relevance',
  });
  const [debouncedFilters, setDebouncedFilters] = useState(filters);
  const { papers, bookmarks, toggleBookmark, isLoading } = usePapers(debouncedFilters);

  // Popular topics for filtering
  const topicOptions = [
    "Machine Learning", 
    "Artificial Intelligence", 
    "Quantum Computing", 
    "Bioinformatics", 
    "Climate Science", 
    "Neuroscience"
  ];

  // Debounce search queries and filters
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedFilters({
        ...filters,
        query: searchQuery
      });
    }, 300);

    return () => {
      clearTimeout(handler);
    };
  }, [searchQuery, filters]);

  // Update search query when URL changes
  useEffect(() => {
    const query = queryParams.get('q') || "";
    setSearchQuery(query);
    setFilters(prev => ({
      ...prev,
      query
    }));
  }, [location.search]);

  const handleSearch = (query: string) => {
    setSearchQuery(query);
  };

  const handleTopicToggle = (topic: string) => {
    setFilters(prev => {
      const currentTopics = prev.topics || [];
      return {
        ...prev,
        topics: currentTopics.includes(topic)
          ? currentTopics.filter(t => t !== topic)
          : [...currentTopics, topic]
      };
    });
  };

  const handleYearRangeChange = (values: number[]) => {
    setFilters(prev => ({
      ...prev,
      yearRange: [values[0], values[1]]
    }));
  };

  const handleSortChange = (value: string) => {
    setFilters(prev => ({
      ...prev,
      sortBy: value as 'relevance' | 'date' | 'citations'
    }));
  };

  const handleToggleSave = (paper: any) => {
    // Pass the entire paper object instead of just the ID
    // This way we can save mock papers to the database
    toggleBookmark.mutate(paper);
  };

  const renderSearchResults = () => {
    if (isLoading) {
      return Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="space-y-3">
          <Skeleton className="h-[200px] w-full rounded-lg" />
        </div>
      ));
    }

    if (papers.data?.length === 0) {
      return (
        <div className="text-center py-8">
          <h3 className="text-lg font-medium mb-2">No results found</h3>
          <p className="text-muted-foreground">Try adjusting your search or filters</p>
        </div>
      );
    }

    return papers.data?.map((paper) => (
      <ResearchCard 
        key={paper.id}
        {...paper}
        isSaved={bookmarks.data?.includes(paper.id)}
        onToggleSave={() => handleToggleSave(paper)}
      />
    ));
  };

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container pt-24 pb-12">
        <div className="flex flex-col md:flex-row gap-8">
          {/* Left sidebar - Filters */}
          <div className="md:w-64 flex-shrink-0 space-y-6">
            <div>
              <h2 className="font-semibold mb-3">Filters</h2>
              <Accordion type="multiple" defaultValue={["topics", "years"]}>
                <AccordionItem value="topics">
                  <AccordionTrigger className="text-sm">Research Topics</AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-2">
                      {topicOptions.map(topic => (
                        <div key={topic} className="flex items-center space-x-2">
                          <Checkbox 
                            id={`topic-${topic}`}
                            checked={(filters.topics || []).includes(topic)}
                            onCheckedChange={() => handleTopicToggle(topic)}
                          />
                          <label 
                            htmlFor={`topic-${topic}`}
                            className="text-sm cursor-pointer"
                          >
                            {topic}
                          </label>
                        </div>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>
                
                <AccordionItem value="years">
                  <AccordionTrigger className="text-sm">Year Range</AccordionTrigger>
                  <AccordionContent>
                    <div className="px-1 py-4">
                      <Slider
                        defaultValue={[MIN_YEAR, CURRENT_YEAR]}
                        min={MIN_YEAR}
                        max={CURRENT_YEAR}
                        step={1}
                        value={filters.yearRange}
                        onValueChange={handleYearRangeChange}
                        className="mb-6"
                      />
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>{filters.yearRange?.[0]}</span>
                        <span>{filters.yearRange?.[1]}</span>
                      </div>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
              
              <div className="mt-6">
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="w-full"
                  onClick={() => setFilters({
                    query: searchQuery,
                    topics: [],
                    yearRange: [MIN_YEAR, CURRENT_YEAR],
                    sortBy: 'relevance',
                  })}
                >
                  Reset Filters
                </Button>
              </div>
            </div>
          </div>
          
          {/* Main content */}
          <div className="flex-1 space-y-8">
            {/* Search and Sort */}
            <div className="flex flex-col md:flex-row gap-4 items-center">
              <div className="flex-1 w-full">
                <SearchPapers 
                  onSearch={handleSearch}
                  placeholder="Search by title, author, or keywords..."
                  initialValue={searchQuery}
                />
              </div>
              <div className="w-full md:w-48">
                <Select value={filters.sortBy} onValueChange={handleSortChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Sort by" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="relevance">Relevance</SelectItem>
                    <SelectItem value="date">Most Recent</SelectItem>
                    <SelectItem value="citations">Most Cited</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            
            {/* Results count */}
            <div className="text-sm text-muted-foreground">
              {!isLoading && papers.data ? 
                `${papers.data.length} ${papers.data.length === 1 ? 'result' : 'results'} found` : 
                'Searching...'}
            </div>
            
            {/* Search Results */}
            <div className="space-y-6">
              {renderSearchResults()}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Search;
