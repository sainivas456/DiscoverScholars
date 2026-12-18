
import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { OnboardingTopicCard } from '@/components/OnboardingTopicCard';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';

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

type Step = 'welcome' | 'topics' | 'complete';

const Onboarding = () => {
  const [step, setStep] = useState<Step>('welcome');
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const navigate = useNavigate();
  const { isAuthenticated, setOnboardingCompleted, hasCompletedOnboarding, isLoading } = useAuth();
  
  // If already completed onboarding, redirect to topic selection
  useEffect(() => {
    if (!isLoading && isAuthenticated && hasCompletedOnboarding) {
      navigate('/topic-selection');
    } else if (!isLoading && !isAuthenticated) {
      navigate('/auth');
    }
  }, [isAuthenticated, hasCompletedOnboarding, navigate, isLoading]);
  
  const handleTopicToggle = (topicId: string) => {
    setSelectedTopics(prev => 
      prev.includes(topicId) 
        ? prev.filter(id => id !== topicId) 
        : [...prev, topicId]
    );
  };
  
  const handleNext = () => {
    switch(step) {
      case 'welcome':
        setStep('topics');
        break;
      case 'topics':
        setStep('complete');
        // Mark onboarding as complete and save selected topics
        setOnboardingCompleted(selectedTopics);
        setTimeout(() => {
          navigate('/topic-selection');
        }, 2000);
        break;
      default:
        break;
    }
  };
  
  const handleBack = () => {
    switch(step) {
      case 'topics':
        setStep('welcome');
        break;
      default:
        break;
    }
  };
  
  const renderProgressBar = () => {
    const steps = ['welcome', 'topics', 'complete'];
    const currentIndex = steps.indexOf(step);
    const percentage = ((currentIndex) / (steps.length - 1)) * 100;
    
    return (
      <div className="w-full mb-8">
        <div className="h-2 w-full bg-gray-200 rounded-full">
          <div 
            className="h-2 bg-gradient-to-r from-[#9b87f5] to-[#1EAEDB] rounded-full transition-all duration-500" 
            style={{ width: `${percentage}%` }}
          ></div>
        </div>
        <div className="flex justify-between mt-2 text-sm text-muted-foreground">
          <span className={step === 'welcome' ? "text-primary" : ""}>Welcome</span>
          <span className={step === 'topics' ? "text-primary" : ""}>Research Topics</span>
          <span className={step === 'complete' ? "text-primary" : ""}>Complete</span>
        </div>
      </div>
    );
  };

  if (isLoading) {
    return (
      <div className="min-h-screen hero-gradient py-16 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="mt-4 text-muted-foreground">Loading your profile...</p>
        </div>
      </div>
    );
  }
  
  return (
    <div className="min-h-screen hero-gradient py-16">
      <div className="container max-w-4xl">
        {renderProgressBar()}
        
        <div className="bg-white/80 backdrop-blur-sm rounded-xl p-8 shadow-lg animate-fade-in">
          {step === 'welcome' && (
            <div className="text-center">
              <h1 className="text-3xl font-bold mb-6 gradient-text">Welcome to DiscoverScholars</h1>
              <p className="text-xl mb-8 text-muted-foreground">
                Let's personalize your research discovery experience. We'll ask you about your interests to curate content for you.
              </p>
              <Button 
                size="lg" 
                onClick={handleNext}
                className="group bg-gradient-to-r from-[#9b87f5] to-[#1EAEDB] hover:opacity-90"
              >
                Let's Get Started <ArrowRight className="ml-2 group-hover:translate-x-1 transition-transform" />
              </Button>
            </div>
          )}
          
          {step === 'topics' && (
            <div>
              <h2 className="text-2xl font-bold mb-6 gradient-text text-center">Select Your Research Interests</h2>
              <p className="text-center mb-6 text-muted-foreground">Choose topics that interest you to personalize your feed</p>
              
              <div className="grid md:grid-cols-2 gap-4 mb-8">
                {topics.map(topic => (
                  <OnboardingTopicCard 
                    key={topic.id}
                    topic={topic}
                    selected={selectedTopics.includes(topic.id)}
                    onToggle={() => handleTopicToggle(topic.id)}
                  />
                ))}
              </div>
              
              <div className="flex justify-between">
                <Button variant="outline" onClick={handleBack}>
                  <ArrowLeft className="mr-2" /> Back
                </Button>
                <Button 
                  onClick={handleNext} 
                  disabled={selectedTopics.length < 3}
                  className={selectedTopics.length < 3 ? "opacity-50" : "group bg-gradient-to-r from-[#9b87f5] to-[#1EAEDB] hover:opacity-90"}
                >
                  Continue <ArrowRight className="ml-2 group-hover:translate-x-1 transition-transform" />
                </Button>
              </div>
            </div>
          )}
          
          {step === 'complete' && (
            <div className="text-center py-12">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-100 mb-6">
                <Check className="w-8 h-8 text-green-600" />
              </div>
              <h2 className="text-2xl font-bold mb-4">Step 1 Complete!</h2>
              <p className="text-muted-foreground mb-6">Now let's select specific topics you want to follow</p>
              <div className="flex justify-center">
                <div className="w-8 h-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
              </div>
              <p className="text-sm text-muted-foreground mt-4">Redirecting you to topic selection...</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Onboarding;
