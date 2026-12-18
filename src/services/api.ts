
import axios from 'axios';

// Define base URL for API requests
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

// Create axios instance with increased timeout
const axiosInstance = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000, // Increase timeout to 30 seconds
});

// Add request interceptor to include auth token
axiosInstance.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth_token');
  if (token) {
    config.headers['Authorization'] = `Bearer ${token}`;
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

// Add response interceptor for better error handling
axiosInstance.interceptors.response.use(
  (response) => response,
  (error) => {
    // Handle authentication errors
    if (error.response && error.response.status === 401) {
      // Clear auth token if unauthorized
      localStorage.removeItem('auth_token');
      localStorage.removeItem('user_id');
      
      // Redirect to login page if not already there
      if (!window.location.pathname.includes('/auth')) {
        window.location.href = '/auth';
      }
    }
    return Promise.reject(error);
  }
);

// Authentication API
export const authAPI = {
  login: async (email: string, password: string) => {
    const formData = new URLSearchParams();
    formData.append('username', email);
    formData.append('password', password);

    try {
      const response = await axiosInstance.post('/auth/login', formData, {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      });
      return response.data;
    } catch (error: any) {
      console.error('Login error:', error.response?.data || error.message);
      throw new Error(error.response?.data?.detail || 'Login failed. Please check your credentials.');
    }
  },

  signup: async (userData: {
    name: string;
    email: string;
    password: string;
    title?: string;
    institution?: string;
    interests?: string[];
    user_type?: 'researcher' | 'general';
  }) => {
    try {
      const response = await axiosInstance.post('/auth/signup', userData);
      return response.data;
    } catch (error: any) {
      console.error('Signup error:', error.response?.data || error.message);
      throw new Error(error.response?.data?.detail || 'Registration failed. Please try again.');
    }
  },

  verifyToken: async () => {
    try {
      const response = await axiosInstance.get('/auth/verify');
      return response.data;
    } catch (error) {
      console.error('Token verification failed');
      throw error;
    }
  },

  githubLogin: async (code: string, redirectUri: string) => {
    try {
      const response = await axiosInstance.post('/auth/github', { code, redirect_uri: redirectUri });
      return response.data;
    } catch (error: any) {
      console.error('GitHub login error:', error.response?.data || error.message);
      throw new Error(error.response?.data?.detail || 'GitHub authentication failed');
    }
  },
  
  orcidLogin: async (code: string, redirectUri: string) => {
    try {
      const response = await axiosInstance.post('/auth/orcid', { code, redirect_uri: redirectUri });
      return response.data;
    } catch (error: any) {
      console.error('ORCID login error:', error.response?.data || error.message);
      throw new Error(error.response?.data?.detail || 'ORCID authentication failed');
    }
  },

  getCurrentUser: async () => {
    try {
      const response = await axiosInstance.get('/auth/user');
      return response.data;
    } catch (error) {
      console.error('Failed to get current user');
      throw error;
    }
  },
};

// Papers API
export const papersAPI = {
  getPapers: async (filters?: any) => {
    // Build query parameters from filters
    let params = {};
    
    if (filters) {
      if (filters.query) {
        params = { ...params, query: filters.query };
      }
      if (filters.topics && filters.topics.length > 0) {
        params = { ...params, topic: filters.topics };
      }
      if (filters.yearRange && filters.yearRange.length === 2) {
        params = { 
          ...params, 
          year_from: filters.yearRange[0], 
          year_to: filters.yearRange[1] 
        };
      }
      if (filters.sortBy) {
        params = { ...params, sort_by: filters.sortBy };
      }
    }
    
    const response = await axiosInstance.get('/papers', { params });
    return response.data;
  },

  getPaperById: async (id: string) => {
    const response = await axiosInstance.get(`/papers/${id}`);
    return response.data;
  },

  getTrendingPapers: async () => {
    const response = await axiosInstance.get('/papers/trending');
    return response.data;
  },
  
  getSavedPapers: async () => {
    try {
      const userId = localStorage.getItem('user_id');
      if (!userId) {
        throw new Error('User not authenticated');
      }
      const response = await axiosInstance.get(`/users/${userId}/bookmarks`);
      return response.data;
    } catch (error) {
      console.error('Failed to get saved papers:', error);
      throw error;
    }
  },

  toggleBookmark: async (paperId: string) => {
    try {
      const response = await axiosInstance.post(`/papers/${paperId}/bookmark`);
      return response.data;
    } catch (error) {
      console.error('Failed to toggle bookmark:', error);
      throw error;
    }
  },
  
  // New method to save mock paper data
  saveMockPaper: async (paperData: any) => {
    try {
      const response = await axiosInstance.post(`/papers/save-mock-paper`, paperData);
      return response.data;
    } catch (error) {
      console.error('Failed to save mock paper:', error);
      throw error;
    }
  },
  
  downloadPaper: async (paperId: string) => {
    try {
      const userId = localStorage.getItem('user_id');
      if (!userId) {
        throw new Error('User not authenticated');
      }
      
      // First get the download info
      const response = await axiosInstance.post(`/papers/${paperId}/download`);
      
      // Return the download URL and filename
      return {
        download_url: response.data.download_url || `${API_URL}/papers/${paperId}/pdf`,
        filename: response.data.filename || `paper-${paperId}.pdf`
      };
    } catch (error) {
      console.error('Failed to download paper:', error);
      throw error;
    }
  }
};

// Analytics API
export const analyticsAPI = {
  getTopicTrends: async (timeframe: 'week' | 'month' | 'quarter' | 'year') => {
    const response = await axiosInstance.get(`/analytics/topics`, { params: { timeframe } });
    return response.data;
  },

  getCitationGrowth: async () => {
    const response = await axiosInstance.get('/analytics/citations');
    return response.data;
  },

  getResearchActivity: async (timeframe: 'week' | 'month' | 'quarter' | 'year') => {
    const response = await axiosInstance.get(`/analytics/activity`, { params: { timeframe } });
    return response.data;
  },
};

// User profiles API
export const profileAPI = {
  getUserProfile: async (userId: string) => {
    try {
      const response = await axiosInstance.get(`/users/${userId}`);
      return response.data;
    } catch (error) {
      console.error('Error fetching user profile:', error);
      throw error;
    }
  },
  
  // Add methods for papers related to users
  getResearcherPapers: async (userId: string) => {
    const response = await axiosInstance.get(`/users/${userId}/papers`);
    return response.data;
  },
  
  getUserSavedPapers: async (userId: string) => {
    const response = await axiosInstance.get(`/users/${userId}/bookmarks`);
    return response.data;
  },
  
  updateProfile: async (userId: string, profileData: any) => {
    try {
      const response = await axiosInstance.put(`/users/${userId}`, profileData);
      return response.data;
    } catch (error) {
      console.error('Error updating profile:', error);
      throw error;
    }
  },
};

// Fallback to mock data when API fails (for development)
import { mockApi } from './mockData';

// Helper to handle API calls with fallback to mock data
export const callWithFallback = async (apiCall: () => Promise<any>, mockCall: () => Promise<any>) => {
  try {
    return await apiCall();
  } catch (error) {
    console.warn('API call failed, using mock data', error);
    return mockCall();
  }
};
