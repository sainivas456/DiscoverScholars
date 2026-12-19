import React, { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { extractApiError, syncAPI } from "@/services/api";
import { toast } from "@/hooks/use-toast";
import { CANONICAL_DOMAINS, type SyncJobResponse } from "@/types/api";

interface OpenAlexSyncDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultQuery?: string;
}

export const OpenAlexSyncDialog: React.FC<OpenAlexSyncDialogProps> = ({
  open,
  onOpenChange,
  defaultQuery = "",
}) => {
  const [query, setQuery] = useState(defaultQuery);
  const [domain, setDomain] = useState<string>("auto");
  const [limit, setLimit] = useState<number>(25);
  const [job, setJob] = useState<SyncJobResponse | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (defaultQuery) {
      setQuery(defaultQuery);
    }
  }, [defaultQuery]);

  // Poll job while queued or running
  useEffect(() => {
    if (!job || job.status === "completed" || job.status === "failed") return;
    const timer = window.setInterval(async () => {
      try {
        const updated = await syncAPI.getJob(job.id);
        setJob(updated);
        if (updated.status === "completed") {
          queryClient.invalidateQueries({ queryKey: ["papers"] });
          queryClient.invalidateQueries({ queryKey: ["stations"] });
          queryClient.invalidateQueries({ queryKey: ["recommendations"] });
          queryClient.invalidateQueries({ queryKey: ["topicsCatalog"] });
          queryClient.invalidateQueries({ queryKey: ["topicTrends"] });
          queryClient.invalidateQueries({ queryKey: ["graphLandscape"] });
          queryClient.invalidateQueries({ queryKey: ["notifications"] });
          toast({
            title: "OpenAlex sync complete",
            description: `Added ${updated.inserted_count} new papers and ${updated.edges_added} citation edges.`,
          });
        }
      } catch {
        // Keep polling transiently
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [job, queryClient]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) {
      toast({
        title: "Enter a topic or query",
        description: "Please enter at least 2 characters to fetch papers from OpenAlex.",
        variant: "destructive",
      });
      return;
    }

    setIsStarting(true);
    setJob(null);
    try {
      const created = await syncAPI.triggerOpenAlex({
        query: query.trim(),
        domain: domain === "auto" ? undefined : domain,
        limit,
      });
      setJob(created);
    } catch (err) {
      toast({
        title: "Sync could not start",
        description: extractApiError(err),
        variant: "destructive",
      });
    } finally {
      setIsStarting(false);
    }
  };

  const isRunning = isStarting || job?.status === "queued" || job?.status === "running";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RefreshCw className="w-5 h-5 text-primary" />
            Sync Papers from OpenAlex
          </DialogTitle>
          <DialogDescription>
            Fetch real academic works from OpenAlex on demand, embed them locally with{" "}
            <code className="text-xs">all-MiniLM-L6-v2</code> into pgvector, compute Paper Genomes,
            and update the citation graph.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="sync-query">Research Topic or Query</Label>
            <Input
              id="sync-query"
              placeholder="e.g., federated learning healthcare, protein diffusion, climate modeling"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              disabled={isRunning}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Assign to Station Domain</Label>
              <Select value={domain} onValueChange={setDomain} disabled={isRunning}>
                <SelectTrigger>
                  <SelectValue placeholder="Auto-detect" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto-detect from query</SelectItem>
                  {CANONICAL_DOMAINS.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Papers to Fetch</Label>
              <Select
                value={String(limit)}
                onValueChange={(v) => setLimit(Number(v))}
                disabled={isRunning}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">15 papers (fastest)</SelectItem>
                  <SelectItem value="25">25 papers</SelectItem>
                  <SelectItem value="50">50 papers</SelectItem>
                  <SelectItem value="100">100 papers</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {job && (
            <div className="rounded-lg border p-3 text-sm bg-muted/40 space-y-1.5">
              <div className="flex items-center justify-between font-medium">
                <span className="flex items-center gap-2">
                  {job.status === "completed" ? (
                    <CheckCircle2 className="w-4 h-4 text-green-600" />
                  ) : job.status === "failed" ? (
                    <XCircle className="w-4 h-4 text-destructive" />
                  ) : (
                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                  )}
                  <span className="capitalize">{job.status}</span>
                </span>
                <span className="text-xs text-muted-foreground">{job.domain}</span>
              </div>

              {job.status === "completed" && (
                <p className="text-xs text-muted-foreground">
                  Fetched {job.fetched_count} • Inserted <strong>{job.inserted_count}</strong> new •
                  Updated {job.updated_count} • Citation edges added:{" "}
                  <strong>{job.edges_added}</strong>
                </p>
              )}
              {job.status === "failed" && (
                <p className="text-xs text-destructive">{job.error_message || "Sync failed."}</p>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button type="submit" disabled={isRunning}>
              {isRunning ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Syncing & Embedding...
                </>
              ) : (
                "Start Sync"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
