import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { authAPI, extractApiError, registerUnauthorizedHandler, setAccessToken } from "@/services/api";
import { toast } from "@/hooks/use-toast";
import type { UserProfile } from "@/types/api";

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface SignupData {
  name: string;
  email: string;
  password: string;
  user_type: "general" | "researcher";
  title?: string;
  institution?: string;
}

export interface OnboardingPayload {
  stations?: string[];
  focus_tags?: string[];
  has_completed_onboarding: boolean;
  has_selected_topics: boolean;
}

interface AuthContextValue {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  hasCompletedOnboarding: boolean;
  hasSelectedTopics: boolean;
  setUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  refreshUser: () => Promise<UserProfile | null>;
  login: (credentials: LoginCredentials) => Promise<UserProfile>;
  signup: (payload: SignupData) => Promise<UserProfile>;
  updateOnboarding: (payload: OnboardingPayload) => Promise<UserProfile>;
  logout: () => Promise<void>;
  isSubmitting: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const bootedRef = useRef(false);
  const queryClient = useQueryClient();

  const clearSessionState = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    registerUnauthorizedHandler(clearSessionState);
    return () => registerUnauthorizedHandler(null);
  }, [clearSessionState]);

  // Single silent refresh on application boot (reads HttpOnly refresh cookie)
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;

    let cancelled = false;
    authAPI
      .refresh()
      .then((res) => {
        if (!cancelled) {
          setUser(res.user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAccessToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsBootstrapping(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const refreshUser = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const me = await authAPI.me();
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  const loginMutation = useMutation({
    mutationFn: (creds: LoginCredentials) => authAPI.login(creds.email, creds.password),
    onSuccess: (res) => {
      setUser(res.user);
      queryClient.invalidateQueries();
      toast({
        title: "Welcome back",
        description: `Signed in as ${res.user.name}.`,
      });
    },
    onError: (err) => {
      toast({
        title: "Sign in failed",
        description: extractApiError(err, "Please check your email and password."),
        variant: "destructive",
      });
    },
  });

  const signupMutation = useMutation({
    mutationFn: (payload: SignupData) => authAPI.signup(payload),
    onSuccess: (res) => {
      setUser(res.user);
      queryClient.invalidateQueries();
      toast({
        title: "Account created",
        description: "Welcome to DiscoverScholars! Let's personalize your stations.",
      });
    },
    onError: (err) => {
      toast({
        title: "Registration failed",
        description: extractApiError(err, "Unable to create account."),
        variant: "destructive",
      });
    },
  });

  const onboardingMutation = useMutation({
    mutationFn: (payload: OnboardingPayload) => authAPI.updateOnboarding(payload),
    onSuccess: (updatedUser) => {
      setUser(updatedUser);
      queryClient.invalidateQueries({ queryKey: ["stations"] });
      queryClient.invalidateQueries({ queryKey: ["recommendations"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (err) => {
      toast({
        title: "Could not save preferences",
        description: extractApiError(err),
        variant: "destructive",
      });
    },
  });

  const login = useCallback(
    async (creds: LoginCredentials) => {
      const res = await loginMutation.mutateAsync(creds);
      return res.user;
    },
    [loginMutation]
  );

  const signup = useCallback(
    async (payload: SignupData) => {
      const res = await signupMutation.mutateAsync(payload);
      return res.user;
    },
    [signupMutation]
  );

  const updateOnboarding = useCallback(
    async (payload: OnboardingPayload) => onboardingMutation.mutateAsync(payload),
    [onboardingMutation]
  );

  const logout = useCallback(async () => {
    await authAPI.logout();
    clearSessionState();
    toast({
      title: "Signed out",
      description: "You have been logged out safely.",
    });
  }, [clearSessionState]);

  const value: AuthContextValue = {
    user,
    isAuthenticated: Boolean(user),
    isLoading: isBootstrapping,
    hasCompletedOnboarding: Boolean(user?.has_completed_onboarding),
    hasSelectedTopics: Boolean(user?.has_selected_topics),
    setUser,
    refreshUser,
    login,
    signup,
    updateOnboarding,
    logout,
    isSubmitting:
      loginMutation.isPending || signupMutation.isPending || onboardingMutation.isPending,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
