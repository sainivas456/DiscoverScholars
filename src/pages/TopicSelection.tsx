
import React, { useState, useEffect } from 'react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/button';
import { ArrowRight, Check } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { toast } from '@/hooks/use-toast';

const topics = [
  {
    id: 'ml',
    title: 'Machine Learning',
    icon: '🧠',
    description: 'Algorithms and statistical models that computer systems use to perform tasks without explicit instructions.'
  },
  {
    id: 'quantum',
    title: 'Quantum Computing',
    icon: '⚛️',
    description: 'Computing using quantum-mechanical phenomena, such as superposition and entanglement.'
  },
  {
    id: 'bio',
    title: 'Bioinformatics',
    icon: '🧬',
    description: 'Science of collecting and analyzing complex biological data such as genetic codes.'
  },
  {
    id: 'neuro',
    title: 'Neuroscience',
    icon: '🔬',
    description: 'Scientific study of the nervous system and brain function.'
  },
  {
    id: 'climate',
    title: 'Climate Science',
    icon: '🌍',
    description: 'Study of climate, scientifically defined as weather conditions averaged over a period of time.'
  },
  {
    id: 'ai',
    title: 'Artificial Intelligence',
    icon: '🤖',
    description: 'Intelligence demonstrated by machines, as opposed to natural intelligence displayed by humans.'
  }
];

const TopicSelection = () => {
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const navigate = useNavigate();
  const { isAuthenticated, hasSelectedTopics, hasCompletedOnboarding, setTopicsSelected, isLoading } = useAuth();
  
  // Redirect logic based on authentication and onboarding status
  useEffect(() => {
    if (!isLoading) {
      if (!isAuthenticated) {
        navigate('/auth');
      } else if (!hasCompletedOnboarding) {
        navigate('/onboarding');
      } else if (hasSelectedTopics) {
        navigate('/dashboard');
      }
    }
  }, [isAuthenticated, hasCompletedOnboarding, hasSelectedTopics, navigate, isLoading]);
  
  const handleTopicToggle = (topicId: string) => {
    setSelectedTopics(prev => 
      prev.includes(topicId) 
        ? prev.filter(id => id !== topicId) 
        : [...prev, topicId]
    );
  };
  
  const handleContinue = () => {
    if (selectedTopics.length < 1) {
      toast({
        title: "Selection required",
        description: "Please select at least one topic to continue",
        variant: "destructive",
      });
      return;
    }
    
    // Save selected topics to backend
    setTopicsSelected(selectedTopics);
    
    // Show toast and navigate to dashboard
    toast({
      title: "Topics saved",
      description: "Your research interests have been saved",
    });
    
    // Navigate to dashboard
    navigate('/dashboard');
  };
  
  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="mt-4 text-muted-foreground">Loading your profile...</p>
        </div>
      </div>
    );
  }
  
  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      
      <main className="container pt-24 pb-16">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold gradient-text mb-4">Select Your Research Interests</h1>
            <p className="text-lg text-muted-foreground">
              Choose topics that interest you to personalize your research experience
            </p>
          </div>
          
          <div className="grid md:grid-cols-2 gap-4 mb-8">
            {topics.map(topic => (
              <Card 
                key={topic.id}
                className={`p-4 cursor-pointer transition-all glass ${
                  selectedTopics.includes(topic.id) 
                    ? 'border-primary bg-primary/5 shadow-md' 
                    : 'hover:border-gray-300 hover:shadow-sm'
                }`}
                onClick={() => handleTopicToggle(topic.id)}
              >
                <div className="flex items-start gap-3">
                  <div className="text-3xl">{topic.icon}</div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <h3 className="font-medium text-lg">{topic.title}</h3>
                      {selectedTopics.includes(topic.id) && (
                        <span className="rounded-full bg-primary text-white p-1">
                          <Check className="h-4 w-4" />
                        </span>
                      )}
                    </div>
                    <p className="text-muted-foreground text-sm mt-1">{topic.description}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
          
          <div className="flex justify-center">
            <Button 
              size="lg"
              onClick={handleContinue}
              className="group bg-gradient-to-r from-[#9b87f5] to-[#1EAEDB] hover:opacity-90"
            >
              Continue to Dashboard 
              <ArrowRight className="ml-2 group-hover:translate-x-1 transition-transform" />
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
};

export default TopicSelection;
