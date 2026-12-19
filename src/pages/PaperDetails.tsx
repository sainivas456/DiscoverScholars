import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Compass,
  Dna,
  ExternalLink,
  FileText,
  GitFork,
  Users,
} from "lucide-react";
import { Header } from "@/components/Header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ResearchCard } from "@/components/ResearchCard";
import { PaperGenomeViz } from "@/components/PaperGenomeViz";
import { CitationNetwork } from "@/components/CitationNetwork";
import { useBookmarks } from "@/hooks/usePapers";
import { extractApiError, graphAPI, papersAPI } from "@/services/api";
import { toast } from "@/hooks/use-toast";

const PaperDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [citationDepth, setCitationDepth] = useState<1 | 2>(1);
  const { bookmarkedIds, toggleBookmark, openPdf } = useBookmarks();

  const paperId = id ?? "";

  const paperQuery = useQuery({
    queryKey: ["paper", paperId],
    queryFn: () => papersAPI.getById(paperId),
    enabled: Boolean(paperId),
  });

  const genomeQuery = useQuery({
    queryKey: ["paperGenome", paperId],
    queryFn: () => papersAPI.getGenome(paperId),
    enabled: Boolean(paperId),
  });

  const similarQuery = useQuery({
    queryKey: ["paperSimilar", paperId],
    queryFn: () => papersAPI.getSimilar(paperId, 6),
    enabled: Boolean(paperId),
  });

  const citationGraphQuery = useQuery({
    queryKey: ["paperCitationsGraph", paperId, citationDepth],
    queryFn: () => graphAPI.getPaperCitations(paperId, citationDepth),
    enabled: Boolean(paperId),
  });

  const coauthorGraphQuery = useQuery({
    queryKey: ["paperCoauthorsGraph", paperId],
    queryFn: () => graphAPI.getPaperCoauthors(paperId),
    enabled: Boolean(paperId),
  });

  const enhanceGenome = useMutation({
    mutationFn: () => papersAPI.enhanceGenome(paperId),
    onSuccess: (updated) => {
      queryClient.setQueryData(["paperGenome", paperId], updated);
      toast({
        title: "Paper Genome enhanced",
        description: `Synthesized with ${updated.model_name} and cached in PostgreSQL.`,
      });
    },
    onError: (err) => {
      toast({
        title: "AI synthesis unavailable",
        description: extractApiError(err),
        variant: "destructive",
      });
    },
  });

  if (paperQuery.isLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <main className="container pt-24 pb-16 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4" />
            <p className="text-sm text-muted-foreground">Loading paper & genome analysis...</p>
          </div>
        </main>
      </div>
    );
  }

  const paper = paperQuery.data;
  if (paperQuery.isError || !paper) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <main className="container pt-24 pb-16 text-center">
          <h2 className="text-2xl font-bold mb-3">Paper Not Found</h2>
          <p className="text-muted-foreground mb-6">
            This paper could not be found in your local DiscoverScholars database.
          </p>
          <Button onClick={() => navigate("/search")}>Back to Search</Button>
        </main>
      </div>
    );
  }

  const isSaved = bookmarkedIds.has(paper.id) || paper.is_bookmarked;
  const hasExternalSource = Boolean(paper.pdf_url || paper.landing_url || paper.doi);

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <main className="container pt-24 pb-16">
        <div className="flex items-center justify-between mb-6">
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)} className="gap-1.5">
            <ArrowLeft className="w-4 h-4" /> Back
          </Button>
          <Link to="/explore">
            <Button variant="outline" size="sm" className="gap-1.5">
              <Compass className="w-4 h-4" /> Global Citation Map
            </Button>
          </Link>
        </div>

        {/* Paper Header */}
        <section className="bg-white rounded-xl shadow-sm border p-6 mb-8">
          <div className="flex flex-col md:flex-row justify-between items-start gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <Badge>{paper.primary_domain}</Badge>
                {paper.venue && (
                  <Badge variant="outline" className="font-normal">
                    {paper.venue}
                  </Badge>
                )}
                <span className="text-xs font-mono text-muted-foreground">{paper.id}</span>
              </div>

              <h1 className="text-2xl font-bold mb-3 leading-snug">{paper.title}</h1>

              <p className="text-sm text-gray-700 mb-2">
                {paper.authors.length > 0 ? paper.authors.join(", ") : "Authors unavailable"}
              </p>

              <p className="text-sm text-muted-foreground">
                {paper.year} • <strong>{paper.citations.toLocaleString()}</strong> citations
                {paper.doi && (
                  <>
                    {" "}
                    •{" "}
                    <a
                      href={`https://doi.org/${paper.doi}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-600 hover:underline"
                    >
                      DOI: {paper.doi}
                    </a>
                  </>
                )}
              </p>

              {paper.topics.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-4">
                  {paper.topics.map((topic) => (
                    <Link
                      key={topic}
                      to={`/search?q=${encodeURIComponent(topic)}`}
                      className="px-2.5 py-1 bg-primary/10 text-primary rounded-full text-xs hover:bg-primary/20 transition-colors"
                    >
                      {topic}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant={isSaved ? "default" : "outline"}
                size="sm"
                onClick={() => toggleBookmark.mutate(paper.id)}
                className="gap-1.5"
              >
                {isSaved ? (
                  <>
                    <BookmarkCheck className="w-4 h-4" /> Saved
                  </>
                ) : (
                  <>
                    <Bookmark className="w-4 h-4" /> Save
                  </>
                )}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => openPdf.mutate(paper.id)}
                disabled={!hasExternalSource || openPdf.isPending}
                title={
                  hasExternalSource
                    ? paper.pdf_url
                      ? "Open Open-Access PDF"
                      : "Open publisher landing page"
                    : "No open-access URL available"
                }
              >
                {paper.pdf_url ? (
                  <>
                    <FileText className="w-4 h-4" /> Open PDF
                  </>
                ) : (
                  <>
                    <ExternalLink className="w-4 h-4" /> Source
                  </>
                )}
              </Button>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-2">
              Abstract
            </h2>
            <p className="text-sm text-gray-700 leading-relaxed">
              {paper.abstract || "No abstract indexed for this paper."}
            </p>
          </div>
        </section>

        {/* Genome & Graph Exploration Tabs */}
        <section className="bg-white rounded-xl shadow-sm border p-6 mb-8">
          <div className="mb-4">
            <h2 className="text-lg font-semibold mb-1">Paper Intelligence & Graph Explorer</h2>
            <p className="text-sm text-muted-foreground">
              Explore this paper&apos;s dynamically computed Research DNA, directed citation
              ego-network, and author collaboration neighborhood.
            </p>
          </div>

          <Tabs defaultValue="genome">
            <TabsList className="mb-2">
              <TabsTrigger value="genome" className="gap-1.5">
                <Dna className="w-4 h-4" /> Paper Genome
              </TabsTrigger>
              <TabsTrigger value="citations" className="gap-1.5">
                <GitFork className="w-4 h-4" /> Citation Ego-Network
              </TabsTrigger>
              <TabsTrigger value="authors" className="gap-1.5">
                <Users className="w-4 h-4" /> Collaboration Network
              </TabsTrigger>
            </TabsList>

            <TabsContent value="genome" className="pt-3">
              <PaperGenomeViz
                genome={genomeQuery.data}
                isLoading={genomeQuery.isLoading}
                isEnhancing={enhanceGenome.isPending}
                onEnhance={() => enhanceGenome.mutate()}
              />
            </TabsContent>

            <TabsContent value="citations" className="pt-3 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">
                  Directed citations linking this paper to other works in your corpus. Click any
                  neighbor node to inspect it.
                </p>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant={citationDepth === 1 ? "default" : "outline"}
                    onClick={() => setCitationDepth(1)}
                    className="h-7 text-xs"
                  >
                    1-Hop Ego
                  </Button>
                  <Button
                    size="sm"
                    variant={citationDepth === 2 ? "default" : "outline"}
                    onClick={() => setCitationDepth(2)}
                    className="h-7 text-xs"
                  >
                    2-Hop Neighborhood
                  </Button>
                </div>
              </div>
              <CitationNetwork
                graph={citationGraphQuery.data}
                isLoading={citationGraphQuery.isLoading}
                mode="citations"
                onSelectPaper={(pid) => navigate(`/paper/${encodeURIComponent(pid)}`)}
              />
            </TabsContent>

            <TabsContent value="authors" className="pt-3 space-y-3">
              <p className="text-xs text-muted-foreground">
                Co-authorship network derived from real shared publications in PostgreSQL. Thicker
                edges represent repeated collaborations.
              </p>
              <CitationNetwork
                graph={coauthorGraphQuery.data}
                isLoading={coauthorGraphQuery.isLoading}
                mode="coauthors"
              />
            </TabsContent>
          </Tabs>
        </section>

        {/* Semantically Similar Papers (pgvector HNSW + citation boost) */}
        <section>
          <div className="mb-5">
            <h2 className="text-lg font-semibold">Semantically Related Papers</h2>
            <p className="text-xs text-muted-foreground">
              Ranked via 384-dim pgvector cosine similarity with direct citation overlap boost.
            </p>
          </div>
          {similarQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">Finding nearest semantic neighbors...</p>
          ) : (similarQuery.data?.papers.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">No related papers available yet.</p>
          ) : (
            <div className="grid md:grid-cols-2 gap-5">
              {similarQuery.data?.papers.map((rel) => (
                <ResearchCard
                  key={rel.id}
                  paper={rel}
                  isSaved={bookmarkedIds.has(rel.id) || rel.is_bookmarked}
                  onToggleSave={(pid) => toggleBookmark.mutate(pid)}
                />
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default PaperDetails;
