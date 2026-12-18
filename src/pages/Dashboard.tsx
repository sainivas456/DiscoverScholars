
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Header } from '@/components/Header';
import { SearchPapers } from '@/components/SearchPapers';
import { ApiStatus } from '@/components/ApiStatus';
import { ResearchStations } from '@/components/dashboard/ResearchStations';
import { VisualizationGrid } from '@/components/dashboard/VisualizationGrid';
import { ResearchFeed } from '@/components/dashboard/ResearchFeed';
import { mockApi } from '@/services/mockData';
import { usePapers } from '@/hooks/usePapers';

const Dashboard = () => {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState("");
  const [apiStatus, setApiStatus] = useState<'loading' | 'success' | 'error'>('success');
  const [trendingPapers, setTrendingPapers] = useState<any[]>([]);
  const { bookmarks, toggleBookmark } = usePapers();
  
  useEffect(() => {
    // Load trending papers
    const loadTrendingPapers = async () => {
      try {
        setApiStatus('loading');
        const papers = await mockApi.getTrendingPapers();
        setTrendingPapers(papers);
        setApiStatus('success');
      } catch (error) {
        setApiStatus('error');
        console.error('Failed to load trending papers:', error);
      }
    };
    
    loadTrendingPapers();
  }, []);
  
  const handleSearch = (query: string) => {
    setSearchQuery(query);
    if (query.trim()) {
      // Navigate to search page with query parameter
      navigate(`/search?q=${encodeURIComponent(query)}`);
    }
  };
  
  const handleToggleSave = (paperId: string) => {
    toggleBookmark.mutate(paperId);
  };
  
  // Get stations data
  const [stations, setStations] = useState<any[]>([]);
  
  useEffect(() => {
    const loadStations = async () => {
      try {
        // In a real app, this would be an API call
        // For now we'll use the mockStations data
        const mockStations = [
          {
            id: "ml-station",
            title: "Machine Learning",
            papers: [
              {
                id: "paper-1",
                title: "Attention Is All You Need: Transformer Architecture Revisited",
                authors: ["Vaswani A.", "Shazeer N.", "Parmar N."],
                abstract: "The transformer architecture has become the dominant approach in many natural language processing tasks. In this paper, we revisit the original architecture and propose improvements.",
                year: 2023,
                citations: 312
              },
              {
                id: "paper-2",
                title: "Self-Supervised Representation Learning: A Comprehensive Survey",
                authors: ["Chen T.", "Kornblith S.", "Norouzi M."],
                abstract: "Self-supervised learning has emerged as a powerful paradigm for learning representations without relying on labeled data. This survey examines recent advances.",
                year: 2023,
                citations: 189
              },
              {
                id: "paper-3",
                title: "Beyond Accuracy: Behavioral Testing of NLP Models",
                authors: ["Ribeiro M.", "Wu T.", "Guestrin C."],
                abstract: "We propose a framework for behavioral testing of NLP models, going beyond simple accuracy metrics to evaluate linguistic capabilities and failure modes.",
                year: 2022,
                citations: 156
              }
            ]
          },
          {
            id: "quantum-station",
            title: "Quantum Computing",
            papers: [
              {
                id: "paper-4",
                title: "Quantum Advantage in Learning from Experiments",
                authors: ["Huang H.Y.", "Bharti K.", "Rebentrost P."],
                abstract: "We demonstrate a quantum advantage for learning from experiments, where a quantum learning agent interacts with an unknown quantum process and tries to learn a model for it.",
                year: 2023,
                citations: 87
              },
              {
                id: "paper-5",
                title: "Quantum Error Correction with Fracton Codes",
                authors: ["Brown B.J.", "Williamson D.J."],
                abstract: "We investigate quantum error correction with fracton codes, which are a class of topological stabilizer codes with immobile excitations.",
                year: 2022,
                citations: 103
              }
            ]
          },
          {
            id: "bio-station",
            title: "Bioinformatics",
            papers: [
              {
                id: "related-1",
                title: "Deep Learning for Genomic Data Integration",
                authors: ["Wang X.", "Liang Y.", "Kim J."],
                abstract: "We propose a deep learning framework for integrating diverse genomic data types to predict gene expression levels and regulatory elements.",
                year: 2023,
                citations: 124
              },
              {
                id: "related-2",
                title: "Single-Cell Multi-omics Integration Methods",
                authors: ["Stuart T.", "Satija R."],
                abstract: "A comprehensive review of computational methods for integrating multiple single-cell datasets across different modalities and technologies.",
                year: 2023,
                citations: 211
              }
            ]
          }
        ];
        
        setStations(mockStations);
      } catch (error) {
        console.error("Failed to load stations:", error);
      }
    };
    
    loadStations();
  }, []);
  
  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      
      <main className="container pt-24 pb-16">
        {/* Search and API Status */}
        <div className="mb-8 space-y-4">
          <SearchPapers onSearch={handleSearch} />
          {apiStatus !== 'success' && (
            <ApiStatus status={apiStatus} message="Fetching research data..." />
          )}
        </div>
        
        <ResearchStations 
          stations={stations}
          savedPapers={bookmarks.data || []}
          onToggleSave={handleToggleSave}
        />
        
        <VisualizationGrid trendingTopics={[
          { name: "Machine Learning", growth: "+15%", papers: 1250 },
          { name: "Quantum Computing", growth: "+25%", papers: 850 },
          { name: "Climate Science", growth: "+10%", papers: 720 },
          { name: "Bioinformatics", growth: "+18%", papers: 680 }
        ]} />
        
        <ResearchFeed 
          papers={trendingPapers}
          savedPapers={bookmarks.data || []}
          onToggleSave={handleToggleSave}
        />
      </main>
    </div>
  );
};

export default Dashboard;
