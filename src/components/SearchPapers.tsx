
import React, { useState, useEffect } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';

type SearchPapersProps = {
  onSearch: (query: string) => void;
  placeholder?: string;
  initialValue?: string;
};

export const SearchPapers = ({ 
  onSearch, 
  placeholder = "Search papers...",
  initialValue = "" 
}: SearchPapersProps) => {
  const [query, setQuery] = useState(initialValue);
  
  useEffect(() => {
    setQuery(initialValue);
  }, [initialValue]);

  const handleSearch = (event: React.ChangeEvent<HTMLInputElement>) => {
    const newQuery = event.target.value;
    setQuery(newQuery);
    onSearch(newQuery);
  };

  return (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        placeholder={placeholder}
        value={query}
        onChange={handleSearch}
        className="pl-10"
      />
    </div>
  );
};
