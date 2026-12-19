import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";

const Auth: React.FC = () => {
  const [authForm, setAuthForm] = useState<"login" | "signup">("login");
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [signupForm, setSignupForm] = useState({
    name: "",
    email: "",
    password: "",
    userType: "general" as "researcher" | "general",
  });
  const [passwordVisible, setPasswordVisible] = useState(false);

  const {
    login,
    signup,
    isAuthenticated,
    hasCompletedOnboarding,
    hasSelectedTopics,
    isLoading,
    isSubmitting,
  } = useAuth();
  const navigate = useNavigate();

  // Route authenticated users accurately based on onboarding progress
  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      if (!hasCompletedOnboarding) {
        navigate("/onboarding", { replace: true });
      } else if (!hasSelectedTopics) {
        navigate("/topic-selection", { replace: true });
      } else {
        navigate("/dashboard", { replace: true });
      }
    }
  }, [isAuthenticated, hasCompletedOnboarding, hasSelectedTopics, isLoading, navigate]);

  const pw = signupForm.password;
  const passwordValidation = {
    minLength: pw.length >= 8,
    hasUppercase: /[A-Z]/.test(pw),
    hasLowercase: /[a-z]/.test(pw),
    hasNumber: /[0-9]/.test(pw),
    hasSpecial: /[!@#$%^&*(),.?":{}|<>\-_+=~`[\]\\;/']/.test(pw),
  };

  const passwordStrength =
    (passwordValidation.minLength ? 20 : 0) +
    (passwordValidation.hasUppercase ? 20 : 0) +
    (passwordValidation.hasLowercase ? 20 : 0) +
    (passwordValidation.hasNumber ? 20 : 0) +
    (passwordValidation.hasSpecial ? 20 : 0);

  const strengthLabel =
    passwordStrength <= 20
      ? "Very Weak"
      : passwordStrength <= 40
        ? "Weak"
        : passwordStrength <= 60
          ? "Medium"
          : passwordStrength <= 80
            ? "Strong"
            : "Very Strong";

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!loginForm.email.trim() || !loginForm.password) {
      toast({
        title: "Missing credentials",
        description: "Please enter both your email and password.",
        variant: "destructive",
      });
      return;
    }
    try {
      const user = await login({ email: loginForm.email.trim(), password: loginForm.password });
      if (!user.has_completed_onboarding) {
        navigate("/onboarding", { replace: true });
      } else if (!user.has_selected_topics) {
        navigate("/topic-selection", { replace: true });
      } else {
        navigate("/dashboard", { replace: true });
      }
    } catch {
      // Toast handled by AuthContext
    }
  };

  const handleSignup = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = signupForm.name.trim();
    const email = signupForm.email.trim();
    if (name.length < 2) {
      toast({
        title: "Name required",
        description: "Please enter at least 2 characters for your name.",
        variant: "destructive",
      });
      return;
    }
    if (passwordStrength < 100) {
      toast({
        title: "Password too weak",
        description: "Please satisfy all five password requirements.",
        variant: "destructive",
      });
      return;
    }
    try {
      await signup({
        name,
        email,
        password: signupForm.password,
        user_type: signupForm.userType,
      });
      navigate("/onboarding", { replace: true });
    } catch {
      // Toast handled by AuthContext
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-6">
        <div>
          <button
            type="button"
            onClick={() => navigate("/")}
            className="mb-3 text-sm text-indigo-600 hover:underline"
          >
            ← Back to Home
          </button>
          <h2 className="text-center text-3xl font-extrabold text-gray-900">
            {authForm === "login" ? "Sign in to DiscoverScholars" : "Create your account"}
          </h2>
          <p className="mt-1 text-center text-sm text-muted-foreground">
            {authForm === "login"
              ? "Resume your personalized stations and citation maps"
              : "Set up your academic research workspace in under a minute"}
          </p>
        </div>

        <Card className="shadow-md">
          <CardContent className="p-6">
            {authForm === "login" ? (
              <form className="space-y-5" onSubmit={handleLogin}>
                <div className="space-y-1.5">
                  <Label htmlFor="login-email">Email address</Label>
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="you@university.edu"
                    value={loginForm.email}
                    onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="login-password">Password</Label>
                  <div className="relative">
                    <Input
                      id="login-password"
                      type={passwordVisible ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      className="pr-10"
                      value={loginForm.password}
                      onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                    />
                    <button
                      type="button"
                      aria-label={passwordVisible ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600"
                      onClick={() => setPasswordVisible((v) => !v)}
                    >
                      {passwordVisible ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <Button type="submit" className="w-full" disabled={isSubmitting}>
                  {isSubmitting ? "Signing in..." : "Sign in"}
                </Button>
              </form>
            ) : (
              <form className="space-y-5" onSubmit={handleSignup}>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-name">Full Name</Label>
                  <Input
                    id="signup-name"
                    type="text"
                    required
                    placeholder="Dr. Jane Smith"
                    value={signupForm.name}
                    onChange={(e) => setSignupForm({ ...signupForm, name: e.target.value })}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="signup-email">Email address</Label>
                  <Input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="you@university.edu"
                    value={signupForm.email}
                    onChange={(e) => setSignupForm({ ...signupForm, email: e.target.value })}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="signup-password">Password</Label>
                  <div className="relative">
                    <Input
                      id="signup-password"
                      type={passwordVisible ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      className="pr-10"
                      value={signupForm.password}
                      onChange={(e) => setSignupForm({ ...signupForm, password: e.target.value })}
                    />
                    <button
                      type="button"
                      aria-label={passwordVisible ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600"
                      onClick={() => setPasswordVisible((v) => !v)}
                    >
                      {passwordVisible ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  {pw && (
                    <div className="mt-2 space-y-2">
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground">Password Strength</span>
                        <span className="font-medium">{strengthLabel}</span>
                      </div>
                      <Progress value={passwordStrength} className="h-1.5" />
                      <ul className="space-y-1 text-xs text-muted-foreground pt-1">
                        {(
                          [
                            [passwordValidation.minLength, "At least 8 characters"],
                            [passwordValidation.hasUppercase, "At least one uppercase letter"],
                            [passwordValidation.hasLowercase, "At least one lowercase letter"],
                            [passwordValidation.hasNumber, "At least one number"],
                            [passwordValidation.hasSpecial, "At least one special character"],
                          ] as const
                        ).map(([ok, label]) => (
                          <li key={label} className="flex items-center gap-1.5">
                            {ok ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
                            ) : (
                              <AlertCircle className="h-3.5 w-3.5 text-gray-400" />
                            )}
                            <span>{label}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label>Account Type</Label>
                  <Select
                    value={signupForm.userType}
                    onValueChange={(v) =>
                      setSignupForm({ ...signupForm, userType: v as "general" | "researcher" })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="general">General Reader / Student</SelectItem>
                      <SelectItem value="researcher">Academic Researcher (OpenAlex Link)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <Button type="submit" className="w-full" disabled={isSubmitting}>
                  {isSubmitting ? "Creating account..." : "Create Account"}
                </Button>
              </form>
            )}

            <Separator className="my-5" />
            <p className="text-xs text-center text-muted-foreground">
              Protected with Argon2id password hashing and rotating HttpOnly refresh sessions.
            </p>
          </CardContent>
        </Card>

        <div className="text-sm text-center">
          {authForm === "login" ? (
            <>
              Don&apos;t have an account?{" "}
              <button
                type="button"
                onClick={() => setAuthForm("signup")}
                className="font-medium text-indigo-600 hover:underline"
              >
                Sign up
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => setAuthForm("login")}
                className="font-medium text-indigo-600 hover:underline"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default Auth;
