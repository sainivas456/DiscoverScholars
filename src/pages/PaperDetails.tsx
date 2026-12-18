
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/button';
import { ResearchCard } from '@/components/ResearchCard';
import { PaperGenomeViz } from '@/components/PaperGenomeViz';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ArrowLeft, BookmarkCheck, Bookmark, Download, Link, Users } from 'lucide-react';
import { usePapers } from '@/hooks/usePapers';
import { toast } from '@/hooks/use-toast';
import { mockApi } from '@/services/mockData';
import { papersAPI, callWithFallback } from '@/services/api';

const PaperDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [paper, setPaper] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [relatedPapers, setRelatedPapers] = useState<any[]>([]);
  const { toggleBookmark, isBookmarked, downloadPaper, bookmarks } = usePapers();
  
  useEffect(() => {
    const loadPaperDetails = async () => {
      if (!id) return;
      
      setLoading(true);
      try {
        // Try to get the paper from the real API first, then fall back to mock data
        const paperData = await callWithFallback(
          () => papersAPI.getPaperById(id),
          () => mockApi.getPaperById(id)
        );
        
        if (paperData) {
          setPaper(paperData);
          
          // Get related papers
          try {
            const related = await callWithFallback(
              () => papersAPI.getPapers({ query: paperData.title.split(' ').slice(0, 3).join(' ') }),
              () => mockApi.getPapers()
            );
            
            // Filter out the current paper
            const filteredRelated = related.filter((p: any) => p.id !== id).slice(0, 2);
            setRelatedPapers(filteredRelated);
          } catch (error) {
            console.error("Failed to load related papers:", error);
          }
        } else {
          toast({
            title: "Paper not found",
            description: "The requested paper could not be found.",
            variant: "destructive",
          });
          navigate('/search');
        }
      } catch (error) {
        console.error("Failed to load paper details:", error);
        toast({
          title: "Error loading paper",
          description: "There was a problem loading the paper details. Please try again later.",
          variant: "destructive",
        });
      } finally {
        setLoading(false);
      }
    };
    
    loadPaperDetails();
  }, [id, navigate]);
  
  const handleToggleSave = () => {
    if (!paper) return;
    
    // Pass the entire paper object to ensure mock papers are saved correctly
    toggleBookmark.mutate(paper);
  };
  
  const handleBack = () => {
    navigate(-1);
  };
  
  const handleDownload = () => {
    if (!id) return;
    
    toast({
      title: "Downloading paper",
      description: "Preparing your download, please wait...",
    });
    
    downloadPaper.mutate(id);
  };
  
  const handleRelatedPaperToggleSave = (relatedPaper: any) => {
    // Pass the entire paper object to ensure mock papers are saved correctly
    toggleBookmark.mutate(relatedPaper);
  };
  
  // If still loading or no paper found
  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <main className="container pt-24 pb-16 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4"></div>
            <p>Loading paper details...</p>
          </div>
        </main>
      </div>
    );
  }
  
  if (!paper) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <main className="container pt-24 pb-16 flex items-center justify-center">
          <div className="text-center">
            <h2 className="text-2xl font-bold mb-4">Paper Not Found</h2>
            <p className="mb-6">The paper you're looking for doesn't exist or has been removed.</p>
            <Button onClick={() => navigate('/search')}>Back to Search</Button>
          </div>
        </main>
      </div>
    );
  }
  
  // Determine if paper is saved
  const isSaved = bookmarks.data?.includes(id || '');
  
  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      
      <main className="container pt-24 pb-16">
        {/* Navigation */}
        <div className="mb-8">
          <Button variant="ghost" className="flex items-center gap-1" onClick={handleBack}>
            <ArrowLeft className="w-4 h-4" /> Back to results
          </Button>
        </div>
        
        {/* Paper header */}
        <section className="bg-white rounded-xl shadow-sm p-6 mb-8">
          <div className="flex justify-between items-start gap-4">
            <div>
              <h1 className="text-2xl font-bold mb-3">{paper.title}</h1>
              <div className="flex flex-wrap gap-1 text-sm mb-2">
                {paper.authors.map((author: string, index: number) => (
                  <span key={index}>
                    {author}{index < paper.authors.length - 1 ? ", " : ""} 
                  </span>
                ))}
              </div>
              <p className="text-sm text-muted-foreground">
                {paper.year} • {paper.citations} citations
              </p>
              <div className="flex flex-wrap gap-2 mt-4">
                {paper.topics && paper.topics.map((topic: string, index: number) => (
                  <span 
                    key={index}
                    className="px-2 py-1 bg-primary/10 text-primary rounded-full text-xs"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button 
                variant="outline" 
                size="sm"
                onClick={handleToggleSave}
                className="flex items-center gap-1"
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
                className="flex items-center gap-1"
                onClick={handleDownload}
                disabled={downloadPaper.isPending}
              >
                <Download className="w-4 h-4" /> PDF
              </Button>
            </div>
          </div>
          
          <div className="mt-6">
            <h2 className="text-lg font-medium mb-2">Abstract</h2>
            <p className="text-muted-foreground">{paper.abstract}</p>
          </div>
        </section>
        
        {/* Paper genome visualization - always shown by default */}
        <section className="bg-white rounded-xl shadow-sm p-6 mb-8">
          <div className="mb-4">
            <h2 className="text-lg font-medium mb-1">Paper Genome Analysis</h2>
            <p className="text-sm text-muted-foreground">
              Visual representation of the paper's research DNA
            </p>
          </div>
          
          <Tabs defaultValue="genome">
            <TabsList>
              <TabsTrigger value="genome">Paper Genome</TabsTrigger>
              <TabsTrigger value="citations"><Link className="w-4 h-4 mr-2" />Citation Network</TabsTrigger>
              <TabsTrigger value="authors"><Users className="w-4 h-4 mr-2" />Collaboration Network</TabsTrigger>
            </TabsList>
            <TabsContent value="genome" className="py-4">
              <PaperGenomeViz />
            </TabsContent>
            <TabsContent value="citations" className="py-4">
              <div className="h-64 flex items-center justify-center border rounded-md bg-gray-50">
                <p className="text-muted-foreground">Citation network visualization will appear here</p>
              </div>
            </TabsContent>
            <TabsContent value="authors" className="py-4">
              <div className="h-64 flex items-center justify-center border rounded-md bg-gray-50">
                <p className="text-muted-foreground">Author collaboration network will appear here</p>
              </div>
            </TabsContent>
          </Tabs>
        </section>
        
        {/* Related papers */}
        <section>
          <h2 className="text-lg font-medium mb-6">Related Papers</h2>
          <div className="grid gap-6">
            {relatedPapers.map((paper) => (
              <ResearchCard 
                key={paper.id}
                {...paper}
                isSaved={bookmarks.data?.includes(paper.id)}
                onToggleSave={() => handleRelatedPaperToggleSave(paper)}
              />
            ))}
          </div>
        </section>
      </main>
    </div>
  );
};

export default PaperDetails;
