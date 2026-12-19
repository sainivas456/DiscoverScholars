import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { RefreshCw, Sparkles } from "lucide-react";
import { Header } from "@/components/Header";
import { SearchPapers } from "@/components/SearchPapers";
import { ResearchCard } from "@/components/ResearchCard";
import { OpenAlexSyncDialog } from "@/components/OpenAlexSyncDialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { useBookmarks, usePapersSearch } from "@/hooks/usePapers";
import { CANONICAL_DOMAINS } from "@/types/api";

const CURRENT_YEAR = new Date().getFullYear();
const MIN_YEAR = 2005;
const PAGE_SIZE = 20;

const Search: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get("q") || "";
  const initialDomain = searchParams.get("domain");

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [selectedDomains, setSelectedDomains] = useState<string[]>(
    initialDomain ? [initialDomain] : []
  );
  const [yearRange, setYearRange] = useState<[number, number]>([MIN_YEAR, CURRENT_YEAR]);
  const [sortBy, setSortBy] = useState<"relevance" | "date" | "citations">("relevance");
  const [offset, setOffset] = useState(0);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [syncOpen, setSyncOpen] = useState(false);

  const { bookmarkedIds, toggleBookmark } = useBookmarks();

  // Keep state synchronized when URL query params change (e.g. clicking Browse <Station>)
  useEffect(() => {
    const q = searchParams.get("q") || "";
    const dom = searchParams.get("domain");
    setSearchQuery(q);
    setDebouncedQuery(q);
    if (dom) {
      setSelectedDomains([dom]);
    }
    setOffset(0);
  }, [searchParams]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery);
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const searchResult = usePapersSearch({
    query: debouncedQuery || undefined,
    domains: selectedDomains.length > 0 ? selectedDomains : undefined,
    yearFrom: yearRange[0],
    yearTo: yearRange[1],
    sortBy,
    limit: PAGE_SIZE,
    offset,
  });

  const handleDomainToggle = (domain: string) => {
    setOffset(0);
    setSelectedDomains((prev) =>
      prev.includes(domain) ? prev.filter((d) => d !== domain) : [...prev, domain]
    );
  };

  const resetFilters = () => {
    setSelectedDomains([]);
    setYearRange([MIN_YEAR, CURRENT_YEAR]);
    setSortBy("relevance");
    setOffset(0);
    setSearchParams(searchQuery.trim() ? { q: searchQuery.trim() } : {});
  };

  const data = searchResult.data;
  const total = data?.total ?? 0;
  const items = data?.items ?? [];

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <main className="container pt-24 pb-12">
        <div className="flex flex-col md:flex-row gap-8">
          {/* Left Filter Sidebar */}
          <aside className="md:w-64 shrink-0 space-y-5">
            <div className="bg-white rounded-xl border p-4 shadow-sm">
              <h2 className="font-semibold text-sm mb-2">Filters</h2>
              <Accordion type="multiple" defaultValue={["domains", "years"]}>
                <AccordionItem value="domains">
                  <AccordionTrigger className="text-sm">Research Domains</AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-2.5 pt-1">
                      {CANONICAL_DOMAINS.map((domain) => (
                        <div key={domain} className="flex items-center space-x-2">
                          <Checkbox
                            id={`domain-${domain}`}
                            checked={selectedDomains.includes(domain)}
                            onCheckedChange={() => handleDomainToggle(domain)}
                          />
                          <label
                            htmlFor={`domain-${domain}`}
                            className="text-xs cursor-pointer leading-tight"
                          >
                            {domain}
                          </label>
                        </div>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="years">
                  <AccordionTrigger className="text-sm">Publication Year</AccordionTrigger>
                  <AccordionContent>
                    <div className="px-1 py-3">
                      <Slider
                        min={MIN_YEAR}
                        max={CURRENT_YEAR}
                        step={1}
                        value={yearRange}
                        onValueChange={(vals) => {
                          setYearRange([vals[0] ?? MIN_YEAR, vals[1] ?? CURRENT_YEAR]);
                          setOffset(0);
                        }}
                        className="mb-4"
                      />
                      <div className="flex justify-between text-xs text-muted-foreground font-mono">
                        <span>{yearRange[0]}</span>
                        <span>{yearRange[1]}</span>
                      </div>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>

              <Button
                variant="outline"
                size="sm"
                className="w-full mt-4"
                onClick={resetFilters}
              >
                Reset Filters
              </Button>
            </div>
          </aside>

          {/* Main Results Column */}
          <div className="flex-1 space-y-6">
            <div className="flex flex-col md:flex-row gap-3 items-center">
              <div className="flex-1 w-full">
                <SearchPapers
                  onSearch={(q) => setSearchQuery(q)}
                  placeholder="Semantic search by concept, method, or research question..."
                  initialValue={searchQuery}
                />
              </div>
              <div className="w-full md:w-44">
                <Select
                  value={sortBy}
                  onValueChange={(v) => {
                    setSortBy(v as "relevance" | "date" | "citations");
                    setOffset(0);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Sort by" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="relevance">Relevance</SelectItem>
                    <SelectItem value="citations">Most Cited</SelectItem>
                    <SelectItem value="date">Most Recent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2 text-muted-foreground">
                {searchResult.isLoading ? (
                  <span>Searching pgvector index...</span>
                ) : (
                  <>
                    <span>
                      Showing <strong>{items.length}</strong> of{" "}
                      <strong>{total.toLocaleString()}</strong> papers
                    </span>
                    {data?.search_mode === "hybrid_semantic" && (
                      <Badge variant="secondary" className="text-xs gap-1">
                        <Sparkles className="w-3 h-3 text-indigo-600" />
                        Hybrid Semantic + Full-Text
                      </Badge>
                    )}
                  </>
                )}
              </div>

              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs"
                onClick={() => setSyncOpen(true)}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Fetch more from OpenAlex
              </Button>
            </div>

            <div className="space-y-4">
              {searchResult.isLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-44 w-full rounded-xl" />
                ))
              ) : items.length === 0 ? (
                <div className="rounded-xl border bg-white p-10 text-center space-y-3">
                  <h3 className="text-lg font-medium">No matching papers in local corpus</h3>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    Try adjusting filters or import fresh papers directly from OpenAlex for{" "}
                    {debouncedQuery ? `"${debouncedQuery}"` : "this domain"}.
                  </p>
                  <Button size="sm" onClick={() => setSyncOpen(true)} className="gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5" /> Sync from OpenAlex
                  </Button>
                </div>
              ) : (
                items.map((paper) => (
                  <ResearchCard
                    key={paper.id}
                    paper={paper}
                    isSaved={bookmarkedIds.has(paper.id) || paper.is_bookmarked}
                    onToggleSave={(pid) => toggleBookmark.mutate(pid)}
                  />
                ))
              )}
            </div>

            {total > PAGE_SIZE && (
              <div className="flex items-center justify-between pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                >
                  Previous
                </Button>
                <span className="text-xs text-muted-foreground">
                  Page {Math.floor(offset / PAGE_SIZE) + 1} of {Math.ceil(total / PAGE_SIZE)}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset + PAGE_SIZE >= total}
                  onClick={() => setOffset(offset + PAGE_SIZE)}
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        </div>
      </main>

      <OpenAlexSyncDialog
        open={syncOpen}
        onOpenChange={setSyncOpen}
        defaultQuery={debouncedQuery || selectedDomains[0] || ""}
      />
    </div>
  );
};

export default Search;
