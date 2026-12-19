import React, { useState } from "react";
import { Award, BookOpen, CheckCircle2, Loader2, Search } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { extractApiError, usersAPI } from "@/services/api";
import { toast } from "@/hooks/use-toast";
import type { OpenAlexAuthorCandidate } from "@/types/api";

interface OpenAlexAuthorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultName: string;
  isLinking: boolean;
  onLink: (authorId: string) => Promise<void>;
}

export const OpenAlexAuthorDialog: React.FC<OpenAlexAuthorDialogProps> = ({
  open,
  onOpenChange,
  defaultName,
  isLinking,
  onLink,
}) => {
  const [query, setQuery] = useState(defaultName);
  const [results, setResults] = useState<OpenAlexAuthorCandidate[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searched, setSearched] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setIsSearching(true);
    try {
      const candidates = await usersAPI.searchOpenAlexAuthors(query.trim());
      setResults(candidates);
      setSearched(true);
    } catch (err) {
      toast({
        title: "OpenAlex author search failed",
        description: extractApiError(err),
        variant: "destructive",
      });
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[580px] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Link Your OpenAlex Researcher Profile</DialogTitle>
          <DialogDescription>
            Claim your public OpenAlex Author ID (no OAuth required) to sync real citations, h-index,
            and authored publications onto your DiscoverScholars profile.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSearch} className="flex gap-2 mt-2">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search researcher name (e.g., Yoshua Bengio, Yann LeCun)..."
          />
          <Button type="submit" disabled={isSearching}>
            {isSearching ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
          </Button>
        </form>

        <div className="space-y-3 mt-4">
          {results.map((cand) => (
            <div
              key={cand.id}
              className="border rounded-lg p-3.5 flex items-start justify-between gap-4 hover:bg-muted/30"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-semibold text-sm">{cand.name}</p>
                  <span className="text-[11px] font-mono text-muted-foreground">{cand.id}</span>
                </div>
                <p className="text-xs text-muted-foreground mb-2">
                  {cand.institution || "Independent / Unlisted institution"}
                </p>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground mb-2">
                  <span className="flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5" /> {cand.works_count.toLocaleString()} works
                  </span>
                  <span className="flex items-center gap-1">
                    <Award className="w-3.5 h-3.5" /> {cand.citations_count.toLocaleString()}{" "}
                    citations
                  </span>
                  <span>h-index: {cand.h_index}</span>
                </div>
                {cand.top_topics.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {cand.top_topics.map((t) => (
                      <Badge key={t} variant="secondary" className="text-[10px]">
                        {t}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              <Button
                size="sm"
                variant="outline"
                disabled={isLinking}
                onClick={async () => {
                  await onLink(cand.id);
                  onOpenChange(false);
                }}
                className="shrink-0 gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Link
              </Button>
            </div>
          ))}

          {searched && results.length === 0 && !isSearching && (
            <p className="text-sm text-muted-foreground text-center py-6">
              No matching OpenAlex authors found for &ldquo;{query}&rdquo;.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
