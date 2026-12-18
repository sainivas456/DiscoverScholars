
// This is mock data for development purposes.
// It simulates the API responses.

import { PaperFilters } from '@/hooks/usePapers';
import { TimeRange } from '@/hooks/useAnalytics';

const mockPapers = [
  {
    id: "paper-1",
    title: "Deep Learning Advances in Natural Language Processing",
    authors: ["John Doe", "Jane Smith", "Robert Johnson"],
    abstract: "In-depth advances in deep learning applied to natural language processing tasks, with a focus on transformer architectures and their applications in various domains. This paper provides a comprehensive survey of recent developments in the field, highlighting key innovations and future directions. We analyze the impact of self-attention mechanisms and contextual embeddings on performance across a range of NLP benchmarks.",
    year: 2023,
    citations: 156,
    topics: ["Deep Learning", "NLP", "Transformers"],
  },
  {
    id: "paper-2",
    title: "The Evolution of Convolutional Neural Networks in Image Recognition",
    authors: ["Emily White", "Michael Brown"],
    abstract: "A detailed exploration of the evolution of convolutional neural networks (CNNs) and their pivotal role in advancing image recognition technology. This paper traces the development of CNN architectures from their inception to the latest innovations, highlighting the key milestones and breakthroughs that have shaped the field. We delve into the architectural nuances of various CNN models, examining their strengths and limitations in addressing complex image recognition challenges.",
    year: 2022,
    citations: 123,
    topics: ["Computer Vision", "CNN", "Image Recognition"],
  },
  {
    id: "paper-3",
    title: "Quantum Computing: A New Era for Scientific Computation",
    authors: ["Robert Green", "Linda Gray"],
    abstract: "An accessible introduction to the principles and applications of quantum computing, tailored for scientists and researchers across various disciplines. This paper elucidates the fundamental concepts of quantum mechanics that underpin quantum computing, such as superposition and entanglement, and explores their potential to revolutionize scientific computation. We discuss the architecture of quantum computers, the challenges in their development, and the promising algorithms that could solve currently intractable problems.",
    year: 2024,
    citations: 98,
    topics: ["Quantum Computing", "Algorithms", "Scientific Computation"],
  },
  {
    id: "paper-4",
    title: "Sustainable Energy Solutions: Innovations and Challenges",
    authors: ["Susan Black", "David Blue"],
    abstract: "An overview of the latest innovations in sustainable energy technologies, addressing the critical challenges in transitioning to a low-carbon economy. This paper examines a range of renewable energy sources, including solar, wind, hydro, and geothermal, assessing their potential to meet global energy demands while minimizing environmental impact. We analyze the technological advancements, economic considerations, and policy frameworks necessary for widespread adoption of sustainable energy solutions.",
    year: 2023,
    citations: 76,
    topics: ["Sustainable Energy", "Renewable Energy", "Climate Change"],
  },
  {
    id: "paper-5",
    title: "The Impact of AI on Healthcare: Transforming Diagnostics and Treatment",
    authors: ["Karen Red", "Peter Purple"],
    abstract: "A comprehensive analysis of the transformative impact of artificial intelligence (AI) on healthcare, focusing on its applications in diagnostics, treatment planning, and personalized medicine. This paper explores how AI technologies, such as machine learning and natural language processing, are being used to improve the accuracy and efficiency of medical diagnoses, develop tailored treatment strategies, and enhance patient outcomes. We discuss the ethical considerations, regulatory challenges, and future directions of AI in healthcare.",
    year: 2022,
    citations: 54,
    topics: ["AI", "Healthcare", "Diagnostics", "Personalized Medicine"],
  },
];

let mockBookmarks = ['paper-1', 'paper-3'];

// Mock data for analytics
const mockTopicTrends = [
  { name: 'Machine Learning', monthly: [45, 52, 61, 67, 89], yearly: [340, 420, 590, 720, 890] },
  { name: 'Quantum Computing', monthly: [32, 38, 45, 53, 76], yearly: [220, 310, 420, 560, 760] },
  { name: 'Climate Science', monthly: [41, 48, 56, 63, 68], yearly: [280, 350, 460, 590, 680] },
  { name: 'Neuroscience', monthly: [35, 41, 48, 55, 62], yearly: [250, 310, 390, 480, 620] },
  { name: 'Bioinformatics', monthly: [28, 34, 42, 49, 58], yearly: [210, 270, 340, 450, 580] }
];

const mockCitationGrowth = {
  '2019': 4200,
  '2020': 5100,
  '2021': 6300,
  '2022': 7500,
  '2023': 9200,
  '2024': 5600  // Partial year
};

const mockResearchActivity = {
  week: [
    { date: '2024-04-28', count: 8, value: 8, papers: 12, categories: ["Machine Learning", "NLP"] },
    { date: '2024-04-29', count: 12, value: 12, papers: 18, categories: ["AI", "Data Science"] },
    { date: '2024-04-30', count: 15, value: 15, papers: 23, categories: ["Machine Learning", "AI"] },
    { date: '2024-05-01', count: 10, value: 10, papers: 15, categories: ["NLP", "Computer Vision"] },
    { date: '2024-05-02', count: 14, value: 14, papers: 21, categories: ["Quantum Computing", "AI"] },
    { date: '2024-05-03', count: 6, value: 6, papers: 9, categories: ["Bioinformatics", "Data Science"] },
    { date: '2024-05-04', count: 4, value: 4, papers: 6, categories: ["Climate Science", "Data Science"] },
  ],
  month: [
    // Week data plus additional days
    { date: '2024-04-28', count: 8, value: 8, papers: 12, categories: ["Machine Learning", "NLP"] },
    { date: '2024-04-29', count: 12, value: 12, papers: 18, categories: ["AI", "Data Science"] },
    { date: '2024-04-30', count: 15, value: 15, papers: 23, categories: ["Machine Learning", "AI"] },
    { date: '2024-05-01', count: 10, value: 10, papers: 15, categories: ["NLP", "Computer Vision"] },
    { date: '2024-05-02', count: 14, value: 14, papers: 21, categories: ["Quantum Computing", "AI"] },
    { date: '2024-05-03', count: 6, value: 6, papers: 9, categories: ["Bioinformatics", "Data Science"] },
    { date: '2024-05-04', count: 4, value: 4, papers: 6, categories: ["Climate Science", "Data Science"] },
    // Additional month data
    { date: '2024-04-05', count: 9, value: 9, papers: 14, categories: ["Machine Learning", "NLP"] },
    { date: '2024-04-06', count: 7, value: 7, papers: 11, categories: ["AI", "Data Science"] },
    { date: '2024-04-07', count: 11, value: 11, papers: 17, categories: ["Machine Learning", "AI"] },
    { date: '2024-04-08', count: 13, value: 13, papers: 20, categories: ["NLP", "Computer Vision"] },
    { date: '2024-04-09', count: 8, value: 8, papers: 12, categories: ["Quantum Computing", "AI"] },
    { date: '2024-04-10', count: 10, value: 10, papers: 15, categories: ["Bioinformatics", "Data Science"] },
    { date: '2024-04-11', count: 5, value: 5, papers: 8, categories: ["Climate Science", "Data Science"] },
  ]
};

// Mock user profiles
const mockProfiles = {
  "user-1": {
    id: "user-1",
    name: "Dr. Alex Johnson",
    email: "alex.johnson@research.edu",
    title: "Associate Professor",
    institution: "University of Science",
    userType: "researcher",
    stats: {
      papers: 24,
      citations: 1872,
      hIndex: 18
    },
    interests: ["Machine Learning", "Artificial Intelligence", "NLP"],
    papers: ["paper-1", "paper-3"]
  },
  "user-2": {
    id: "user-2",
    name: "Sarah Smith",
    email: "sarah.smith@example.com",
    title: "Research Enthusiast",
    institution: "Tech Industries",
    userType: "general",
    joinDate: "2023-08-15",
    interests: ["Quantum Computing", "Renewable Energy"],
    saved_papers_count: 5
  }
};

export const mockApi = {
  getPapers: async (filters?: PaperFilters) => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 500));

    let filteredPapers = [...mockPapers];

    if (filters?.query) {
      const query = filters.query.toLowerCase();
      filteredPapers = filteredPapers.filter(paper =>
        paper.title.toLowerCase().includes(query) ||
        paper.abstract.toLowerCase().includes(query)
      );
    }

    if (filters?.topics && filters.topics.length > 0) {
      filteredPapers = filteredPapers.filter(paper =>
        filters.topics!.every(topic => paper.topics?.includes(topic))
      );
    }

    if (filters?.yearRange) {
      filteredPapers = filteredPapers.filter(
        paper => paper.year >= filters.yearRange![0] && paper.year <= filters.yearRange![1]
      );
    }

    // Simulate sorting
    if (filters?.sortBy === 'date') {
      filteredPapers.sort((a, b) => b.year - a.year);
    } else if (filters?.sortBy === 'citations') {
      filteredPapers.sort((a, b) => b.citations - a.citations);
    } else {
      // Default to relevance (no actual relevance algo, just a placeholder)
      filteredPapers.sort(() => Math.random() - 0.5);
    }

    return filteredPapers;
  },

  getPaperById: async (id: string) => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 300));
    return mockPapers.find(paper => paper.id === id);
  },

  getTrendingPapers: async () => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 400));
    return [...mockPapers].sort(() => Math.random() - 0.5).slice(0, 3);
  },

  getBookmarks: async () => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 300));
    return mockBookmarks;
  },
  
  getSavedPapers: async (userId?: string) => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 300));
    
    // Filter papers based on mockBookmarks
    const savedPapers = mockPapers.filter(paper => mockBookmarks.includes(paper.id));
    return savedPapers;
  },

  toggleBookmark: async (paperId: string) => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 300));

    if (mockBookmarks.includes(paperId)) {
      mockBookmarks = mockBookmarks.filter(id => id !== paperId);
      return { isBookmarked: false };
    } else {
      mockBookmarks.push(paperId);
      return { isBookmarked: true };
    }
  },
  
  downloadPaper: async (paperId: string) => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 800));
    
    // Return mock download information
    return {
      download_url: `https://example.com/papers/${paperId}/download`,
      filename: `paper-${paperId.split('-')[1]}.pdf`,
      paper_id: paperId,
      timestamp: new Date().toISOString()
    };
  },

  // Added missing methods to resolve TypeScript errors
  getTopicTrends: async (timeframe: TimeRange) => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 400));
    return mockTopicTrends;
  },

  getCitationGrowth: async () => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 300));
    return mockCitationGrowth;
  },

  getResearchActivity: async (timeframe: TimeRange) => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 500));
    return {
      data: timeframe === 'week' ? mockResearchActivity.week : mockResearchActivity.month
    };
  },

  // Add user profile related methods
  getUserProfile: async (userId: string) => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 350));
    
    const profile = mockProfiles[userId as keyof typeof mockProfiles];
    if (!profile) {
      throw new Error(`User profile not found for ID: ${userId}`);
    }
    
    return profile;
  }
};

