import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Compass, Dna, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";

const Index: React.FC = () => {
  const { isAuthenticated, hasCompletedOnboarding, hasSelectedTopics, isLoading } = useAuth();
  const navigate = useNavigate();

  const handleGetStarted = () => {
    if (!isAuthenticated) {
      navigate("/auth");
    } else if (!hasCompletedOnboarding) {
      navigate("/onboarding");
    } else if (!hasSelectedTopics) {
      navigate("/topic-selection");
    } else {
      navigate("/dashboard");
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-blue-50 to-purple-100 flex items-center justify-center">
        <div className="w-14 h-14 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50 via-indigo-50/50 to-purple-100">
      <header className="container py-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold text-indigo-600 tracking-tight">DiscoverScholars</h1>
          {isAuthenticated ? (
            <Link to="/dashboard">
              <Button variant="outline">Open Workspace</Button>
            </Link>
          ) : (
            <Link to="/auth">
              <Button variant="outline">Sign In</Button>
            </Link>
          )}
        </div>
      </header>

      <main className="container pt-20 pb-16">
        <div className="max-w-4xl mx-auto text-center">
          <h1 className="text-5xl md:text-6xl font-bold mb-6 text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-cyan-500 leading-tight">
            Discover the Future of Research
          </h1>
          <p className="text-lg md:text-xl text-gray-600 mb-8 max-w-3xl mx-auto">
            A local-first AI research discovery platform powered by pgvector semantic search,
            dynamic Paper Genome breakdowns, live OpenAlex sync, and interactive WebGL citation
            landscapes.
          </p>

          <Button
            size="lg"
            onClick={handleGetStarted}
            className="group bg-gradient-to-r from-indigo-600 to-blue-500 hover:opacity-95 px-8"
          >
            {isAuthenticated ? "Continue to Dashboard" : "Get Started"}
            <ArrowRight className="ml-2 w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </Button>

          <div className="mt-16 grid md:grid-cols-3 gap-6 text-left">
            <div className="bg-white/90 p-7 rounded-xl shadow-sm border">
              <div className="w-11 h-11 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4">
                <Dna className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold mb-2">Dynamic Paper Genome</h3>
              <p className="text-sm text-gray-600 leading-relaxed">
                Every paper is decomposed into Methodology, Applications, Evaluation, and Innovation
                scores locally via embeddings, with optional one-click AI synthesis.
              </p>
            </div>

            <div className="bg-white/90 p-7 rounded-xl shadow-sm border">
              <div className="w-11 h-11 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center mb-4">
                <Compass className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold mb-2">Interactive Citation Map</h3>
              <p className="text-sm text-gray-600 leading-relaxed">
                Explore Louvain modularity clusters, ForceAtlas2 citation landscapes, paper
                ego-networks, and co-authorship graphs directly in the browser via WebGL.
              </p>
            </div>

            <div className="bg-white/90 p-7 rounded-xl shadow-sm border">
              <div className="w-11 h-11 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center mb-4">
                <Sparkles className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold mb-2">Taste-Driven Stations</h3>
              <p className="text-sm text-gray-600 leading-relaxed">
                Your Research Stations and recommendations adapt continuously in vector space to
                your focus tags, bookmarks, and fresh OpenAlex imports.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="container py-8">
        <div className="text-center text-xs text-gray-500">
          DiscoverScholars v1.0 • Local-First Academic Discovery
        </div>
      </footer>
    </div>
  );
};

export default Index;
