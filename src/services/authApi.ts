
import axios from 'axios';

// Get API URL from environment variable - will be your GCP endpoint
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

// Create axios instance with configuration
const apiClient = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000, // 10 second timeout
});

// Track if we're already handling a 401 to prevent multiple redirects
let isHandling401 = false;

// Add request interceptor to include auth token on every request
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth_token');
  if (token) {
    config.headers['Authorization'] = `Bearer ${token}`;
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

// Add response interceptor for better error handling
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    // Handle authentication errors - with protection against redirect loops
    if (error.response && error.response.status === 401 && !isHandling401) {
      isHandling401 = true;
      
      // Clear auth token if unauthorized
      localStorage.removeItem('auth_token');
      localStorage.removeItem('user_id');
      
      // Let React Router handle redirects instead of doing it here
      setTimeout(() => {
        isHandling401 = false; // Reset after a delay
      }, 1000);
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  login: async (email: string, password: string) => {
    try {
      const formData = new URLSearchParams();
      formData.append('username', email);
      formData.append('password', password);

      const response = await apiClient.post('/auth/login', formData, {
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
    user_type: 'researcher' | 'general';
  }) => {
    try {
      const response = await apiClient.post('/auth/signup', userData);
      return response.data;
    } catch (error: any) {
      console.error('Signup error:', error.response?.data || error.message);
      
      // Handle password validation error details
      if (error.response?.data?.detail?.errors) {
        const errorMessage = error.response.data.detail.errors.join('\n');
        throw new Error(errorMessage);
      }
      
      throw new Error(error.response?.data?.detail || 'Registration failed. Please try again.');
    }
  },

  verifyToken: async () => {
    try {
      const response = await apiClient.get('/auth/verify');
      return response.data;
    } catch (error) {
      console.error('Token verification failed');
      throw error;
    }
  },

  orcidLogin: async (code: string, redirectUri: string) => {
    try {
      console.log(`Attempting ORCID login with redirect URI: ${redirectUri}`);
      const response = await apiClient.post('/auth/orcid', { code, redirect_uri: redirectUri });
      return response.data;
    } catch (error: any) {
      console.error('ORCID login error:', error.response?.data || error.message);
      throw new Error(error.response?.data?.detail || 'ORCID authentication failed');
    }
  },

  // Add method to update onboarding status
  updateOnboardingStatus: async (data: {
    has_completed_onboarding: boolean;
    has_selected_topics: boolean;
    selected_topics?: string[];
  }) => {
    try {
      const response = await apiClient.post('/auth/onboarding', data);
      return response.data;
    } catch (error: any) {
      console.error('Onboarding update error:', error.response?.data || error.message);
      throw new Error(error.response?.data?.detail || 'Failed to update onboarding status');
    }
  }
};

export default authApi;
