
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/hooks/use-toast';
import { authApi } from '@/services/authApi';

// Define the specific types for login credentials and signup data
export interface LoginCredentials {
  email: string;
  password: string;
}

export interface SignupData {
  name: string;
  email: string;
  password: string;
  user_type: 'researcher' | 'general';
}

export interface OrcidLoginData {
  code: string;
  redirectUri: string;
}

interface AuthState {
  isAuthenticated: boolean;
  userId: string | null;
  userType: 'researcher' | 'general' | null;
  hasCompletedOnboarding: boolean;
  hasSelectedTopics: boolean;
}

/**
 * Authentication hook providing user authentication state and methods
 * 
 * This hook manages:
 * 1. Authentication state (login/logout)
 * 2. User profile data
 * 3. Onboarding status
 * 4. Multiple auth methods (email/password, OAuth)
 */
export const useAuth = () => {
  // Get token from localStorage on initialization
  const token = localStorage.getItem('auth_token');
  const savedUserId = localStorage.getItem('user_id');
  const savedUserType = localStorage.getItem('user_type') as 'researcher' | 'general' | null;
  const savedOnboarding = localStorage.getItem('has_completed_onboarding') === 'true';
  const savedTopics = localStorage.getItem('has_selected_topics') === 'true';
  
  // State for authentication status and user information
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(!!token);
  const [userId, setUserId] = useState<string | null>(savedUserId);
  const [userType, setUserType] = useState<'researcher' | 'general' | null>(savedUserType);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(savedOnboarding);
  const [hasSelectedTopics, setHasSelectedTopics] = useState<boolean>(savedTopics);
  const [isLoading, setIsLoading] = useState<boolean>(!!token); // Start loading if we have a token to verify
  
  // Use a ref to track if we're verifying to prevent loops
  const isVerifying = useRef(false);
  
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // Function to handle successful authentication
  const handleAuthSuccess = (data: any) => {
    const token = data.access_token || data.token;
    const id = data.user_id || data.userId;
    const type = data.user_type;
    
    if (token && id) {
      // Store auth data in localStorage
      localStorage.setItem('auth_token', token);
      localStorage.setItem('user_id', id);
      
      if (type) {
        localStorage.setItem('user_type', type);
        setUserType(type);
      }
      
      setIsAuthenticated(true);
      setUserId(id);
      
      // Clear and refetch relevant data
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.invalidateQueries({ queryKey: ['bookmarks'] });
      queryClient.invalidateQueries({ queryKey: ['papers'] });
      
      console.log('Authentication successful');
      
      return true;
    }
    return false;
  };

  // Email/Password login mutation
  const login = useMutation({
    mutationFn: (credentials: LoginCredentials) => 
      authApi.login(credentials.email, credentials.password),
    onSuccess: (data: any) => {
      if (handleAuthSuccess(data)) {
        toast({
          title: "Login successful",
          description: "Welcome to DiscoverScholars!",
        });
        
        // Verify will handle where to navigate
        verifyToken();
      }
    },
    onError: (error: any) => {
      toast({
        title: "Login failed",
        description: error instanceof Error ? error.message : "Please check your credentials and try again.",
        variant: "destructive",
      });
    }
  });

  // New user signup mutation
  const signup = useMutation({
    mutationFn: (userData: SignupData) => 
      authApi.signup(userData),
    onSuccess: (data: any) => {
      if (handleAuthSuccess(data)) {
        toast({
          title: "Registration successful",
          description: "Your account has been created.",
        });
        
        // Always navigate new users to onboarding
        navigate('/onboarding');
      }
    },
    onError: (error: any) => {
      toast({
        title: "Registration failed",
        description: error instanceof Error ? error.message : "Please check your information and try again.",
        variant: "destructive",
      });
    }
  });

  // ORCID OAuth login mutation
  const orcidLogin = useMutation({
    mutationFn: (data: OrcidLoginData) => 
      authApi.orcidLogin(data.code, data.redirectUri),
    onSuccess: (data: any) => {
      if (handleAuthSuccess(data)) {
        toast({
          title: "Authentication successful",
          description: "Welcome to DiscoverScholars!",
        });
        
        // Verify will handle where to navigate
        verifyToken();
      }
    },
    onError: (error: any) => {
      toast({
        title: "Authentication failed",
        description: error instanceof Error ? error.message : "Authentication failed.",
        variant: "destructive",
      });
      navigate('/auth');
    }
  });

  // API call to update onboarding status in the backend
  const updateOnboardingStatus = useMutation({
    mutationFn: (data: { 
      has_completed_onboarding: boolean; 
      has_selected_topics: boolean;
      selected_topics?: string[];
    }) => {
      return authApi.updateOnboardingStatus(data);
    },
    onSuccess: (data) => {
      // After successful update, update local state
      if (data) {
        setHasCompletedOnboarding(data.has_completed_onboarding);
        setHasSelectedTopics(data.has_selected_topics);
        
        // Update localStorage
        localStorage.setItem('has_completed_onboarding', data.has_completed_onboarding.toString());
        localStorage.setItem('has_selected_topics', data.has_selected_topics.toString());
      }
      
      // Refresh auth state
      verifyToken();
    },
    onError: (error: any) => {
      console.error("Failed to update onboarding status:", error);
      toast({
        title: "Update failed",
        description: "Failed to update your onboarding status. Please try again.",
        variant: "destructive",
      });
    }
  });

  // Mark onboarding as completed via API
  const setOnboardingCompleted = (selectedTopics?: string[]) => {
    updateOnboardingStatus.mutate({
      has_completed_onboarding: true, 
      has_selected_topics: false,
      selected_topics: selectedTopics
    });
  };

  // Mark topic selection as completed via API
  const setTopicsSelected = (selectedTopics?: string[]) => {
    updateOnboardingStatus.mutate({
      has_completed_onboarding: true, 
      has_selected_topics: true,
      selected_topics: selectedTopics
    });
  };

  // Logout functionality
  const logout = () => {
    // Clear all auth data from localStorage
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user_id');
    localStorage.removeItem('user_type');
    localStorage.removeItem('has_completed_onboarding');
    localStorage.removeItem('has_selected_topics');
    
    // Reset state
    setIsAuthenticated(false);
    setUserId(null);
    setUserType(null);
    setHasCompletedOnboarding(false);
    setHasSelectedTopics(false);
    
    // Clear cached data
    queryClient.clear();
    
    // Notify user
    toast({
      title: "Logged out",
      description: "You have been successfully logged out.",
    });
    
    // Redirect to home page after logout
    navigate('/', { replace: true });
  };

  // Verify token validity and get user state
  const verifyToken = async () => {
    // Skip verification if we don't have a token
    if (!localStorage.getItem('auth_token')) {
      setIsAuthenticated(false);
      setIsLoading(false);
      return;
    }
    
    // Prevent verification loops
    if (isVerifying.current) return;
    
    isVerifying.current = true;
    setIsLoading(true);
    
    try {
      const token = localStorage.getItem('auth_token');
      
      if (!token) {
        setIsAuthenticated(false);
        setIsLoading(false);
        isVerifying.current = false;
        return;
      }
      
      // Verify token with the backend
      const verifyResult = await authApi.verifyToken();
      
      if (verifyResult.isValid) {
        // Update state with backend values
        setIsAuthenticated(true);
        setUserId(verifyResult.userId);
        setUserType(verifyResult.user_type || null);
        setHasCompletedOnboarding(verifyResult.has_completed_onboarding);
        setHasSelectedTopics(verifyResult.has_selected_topics);
        
        // Update localStorage with latest values from backend
        localStorage.setItem('user_id', verifyResult.userId);
        if (verifyResult.user_type) {
          localStorage.setItem('user_type', verifyResult.user_type);
        }
        localStorage.setItem('has_completed_onboarding', verifyResult.has_completed_onboarding.toString());
        localStorage.setItem('has_selected_topics', verifyResult.has_selected_topics.toString());
        
        console.log('Token verified successfully, auth state:', {
          isAuthenticated: true,
          userId: verifyResult.userId,
          userType: verifyResult.user_type,
          hasCompletedOnboarding: verifyResult.has_completed_onboarding,
          hasSelectedTopics: verifyResult.has_selected_topics
        });
        
        // Navigate based on verified onboarding state
        const currentPath = window.location.pathname;
        
        // Only redirect if we're not already at the correct location
        if (currentPath === '/auth' || currentPath === '/') {
          if (!verifyResult.has_completed_onboarding) {
            navigate('/onboarding');
          } else if (!verifyResult.has_selected_topics) {
            navigate('/topic-selection');
          } else {
            navigate('/dashboard');
          }
        }
      } else {
        // Token invalid
        logout();
      }
    } catch (error) {
      console.error("Token verification failed:", error);
      // Token verification failed, clear all auth data
      logout();
    } finally {
      setIsLoading(false);
      isVerifying.current = false;
    }
  };

  // Verify token on mount - only once
  useEffect(() => {
    const token = localStorage.getItem('auth_token');
    // Only verify if we have a token
    if (token) {
      verifyToken();
    } else {
      setIsLoading(false);
    }
    // No dependencies to prevent re-running
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Check if user is a verified researcher
  const isVerifiedResearcher = userType === 'researcher' && !!localStorage.getItem('is_verified_researcher');

  return {
    // Authentication state
    isAuthenticated,
    userId,
    userType,
    
    // User journey state
    hasCompletedOnboarding,
    hasSelectedTopics,
    isVerifiedResearcher,
    
    // User journey actions
    setOnboardingCompleted,
    setTopicsSelected,
    
    // Authentication methods
    login,
    signup,
    orcidLogin,
    logout,
    verifyToken,
    
    // Loading state
    isLoading: isLoading || login.isPending || signup.isPending || 
               orcidLogin.isPending || updateOnboardingStatus.isPending
  };
};

export default useAuth;
