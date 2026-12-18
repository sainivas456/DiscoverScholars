
import React from 'react';
import { Button } from '@/components/ui/button';
import { ArrowRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';

const Index = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();
  
  // Handle the "Get Started" button click - simplified to avoid redirect loops
  const handleGetStarted = () => {
    if (isAuthenticated) {
      // Check onboarding status to determine where to navigate
      const hasCompletedOnboarding = localStorage.getItem('has_completed_onboarding');
      const hasSelectedTopics = localStorage.getItem('has_selected_topics');
      
      if (!hasCompletedOnboarding) {
        navigate('/onboarding');
      } else if (!hasSelectedTopics) {
        navigate('/topic-selection');
      } else {
        navigate('/dashboard');
      }
    } else {
      navigate('/auth');
    }
  };
  
  // Show loading state while checking authentication
  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-blue-50 to-purple-100 flex items-center justify-center">
        <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }
  
  // Always show the landing page, regardless of authentication status
  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50 to-purple-100">
      <header className="container py-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold text-blue-600">DiscoverScholars</h1>
          {isAuthenticated ? (
            <Link to="/dashboard">
              <Button variant="outline">Dashboard</Button>
            </Link>
          ) : (
            <Link to="/auth">
              <Button variant="outline">Sign In</Button>
            </Link>
          )}
        </div>
      </header>
      
      <main className="container pt-24 pb-16">
        <div className="max-w-4xl mx-auto text-center">
          <h1 className="text-5xl md:text-6xl font-bold mb-6 text-transparent bg-clip-text bg-gradient-to-r from-blue-500 to-cyan-400">
            Discover the Future of Research
          </h1>
          <p className="text-xl text-gray-600 mb-8 max-w-3xl mx-auto">
            Experience an AI-powered research discovery platform that learns from your interests and
            guides you through the evolving landscape of academic knowledge.
          </p>
          
          <Button 
            size="lg" 
            onClick={handleGetStarted}
            className="group bg-gradient-to-r from-indigo-500 to-blue-500 hover:opacity-90"
          >
            Get Started <ArrowRight className="ml-2 group-hover:translate-x-1 transition-transform" />
          </Button>
          
          <div className="mt-16 grid md:grid-cols-3 gap-8">
            <div className="bg-white p-8 rounded-xl shadow-sm">
              <div className="text-indigo-400 mb-4">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M12 17C14.7614 17 17 14.7614 17 12C17 9.23858 14.7614 7 12 7C9.23858 7 7 9.23858 7 12C7 14.7614 9.23858 17 12 17Z" stroke="currentColor" strokeWidth="2" />
                  <path d="M12 3C16.9706 3 21 7.02944 21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3Z" stroke="currentColor" strokeWidth="2" />
                  <path d="M3.5 11C5.5 12 8.5 14 12 14C15.5 14 18.5 12 20.5 11" stroke="currentColor" strokeWidth="2" />
                </svg>
              </div>
              <h3 className="text-xl font-medium mb-2">Paper Genome System</h3>
              <p className="text-gray-600">
                Each paper is analyzed and broken down into its fundamental research 'DNA' components for deeper understanding.
              </p>
            </div>
            
            <div className="bg-white p-8 rounded-xl shadow-sm">
              <div className="text-indigo-400 mb-4">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M3 9L7 5M7 5L11 9M7 5V19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  <path d="M14 15L17 12M17 12L20 15M17 12V19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <h3 className="text-xl font-medium mb-2">Interactive Exploration</h3>
              <p className="text-gray-600">
                Visualize and navigate through research networks and citation graphs with intuitive interactive tools.
              </p>
            </div>
            
            <div className="bg-white p-8 rounded-xl shadow-sm">
              <div className="text-indigo-400 mb-4">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M12 4L14.0716 9.60081L20 10.1459L15.6585 14.3541L16.8902 20L12 17.125L7.10985 20L8.34153 14.3541L4 10.1459L9.92838 9.60081L12 4Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <h3 className="text-xl font-medium mb-2">Future Predictions</h3>
              <p className="text-gray-600">
                Stay ahead with AI-powered forecasts of emerging research trends and breakthrough predictions.
              </p>
            </div>
          </div>
        </div>
      </main>
      
      <footer className="container py-8">
        <div className="text-center text-sm text-gray-500">
          <p>© 2025 DiscoverScholars. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
};

export default Index;
