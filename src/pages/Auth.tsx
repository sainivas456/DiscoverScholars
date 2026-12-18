
import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { toast } from '@/hooks/use-toast';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Mail, CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSearchParams } from 'react-router-dom';
import { Progress } from "@/components/ui/progress";

const Auth = () => {
  const [authForm, setAuthForm] = useState<'login' | 'signup'>('login');
  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [signupForm, setSignupForm] = useState({ 
    name: '', 
    email: '', 
    password: '', 
    userType: 'general' as 'researcher' | 'general' 
  });
  const [passwordStrength, setPasswordStrength] = useState(0);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [passwordValidation, setPasswordValidation] = useState({
    minLength: false,
    hasUppercase: false,
    hasLowercase: false,
    hasNumber: false,
    hasSpecial: false
  });
  
  const { login, signup, isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  
  console.log('Auth page state:', { 
    isAuthenticated, 
    isLoading, 
    authToken: !!localStorage.getItem('auth_token'),
    userId: localStorage.getItem('user_id'),
    hasCompletedOnboarding: localStorage.getItem('has_completed_onboarding'),
    hasSelectedTopics: localStorage.getItem('has_selected_topics')
  });
  
  
  useEffect(() => {
    if (isAuthenticated && !isLoading) {
      
      navigate('/onboarding');
    }
  }, [isAuthenticated, isLoading, navigate]);
  
  useEffect(() => {
    
    const token = searchParams.get('token');
    const userId = searchParams.get('userId');
    
    if (token && userId) {
      console.log('Found token and userId in URL, storing and redirecting');
      
      localStorage.setItem('auth_token', token);
      localStorage.setItem('user_id', userId);
      
      
      localStorage.removeItem('has_completed_onboarding');
      localStorage.removeItem('has_selected_topics');
      
      
      navigate('/onboarding');
      
      toast({
        title: "Authentication successful",
        description: "Welcome to DiscoverScholars!"
      });
    }
  }, [searchParams, navigate]);

  const validatePassword = (password: string) => {
    const minLength = password.length >= 8;
    const hasUppercase = /[A-Z]/.test(password);
    const hasLowercase = /[a-z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(password);
    
    setPasswordValidation({
      minLength,
      hasUppercase,
      hasLowercase,
      hasNumber,
      hasSpecial
    });
    
    // Calculate password strength (0-100)
    let strength = 0;
    if (minLength) strength += 20;
    if (hasUppercase) strength += 20;
    if (hasLowercase) strength += 20;
    if (hasNumber) strength += 20;
    if (hasSpecial) strength += 20;
    
    setPasswordStrength(strength);
  };

  const handleLoginFormChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLoginForm({ ...loginForm, [e.target.name]: e.target.value });
  };

  const handleSignupFormChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = { ...signupForm, [e.target.name]: e.target.value };
    setSignupForm(newValue);
    
    if (e.target.name === 'password') {
      validatePassword(e.target.value);
    }
  };

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    
    if (!loginForm.email) {
      toast({
        title: "Email required",
        description: "Please enter your email to continue.",
        variant: "destructive",
      });
      return;
    }

    if (!loginForm.password) {
      toast({
        title: "Password required",
        description: "Please enter your password to continue.",
        variant: "destructive",
      });
      return;
    }
    
    login.mutate({ email: loginForm.email, password: loginForm.password });
  };

  const handleSignup = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const name = signupForm.name.trim();
    const email = signupForm.email.trim();
    const password = signupForm.password;
    
    if (!name) {
      toast({
        title: "Name required",
        description: "Please enter your name to continue.",
        variant: "destructive",
      });
      return;
    }

    if (!email) {
      toast({
        title: "Email required",
        description: "Please enter your email to continue.",
        variant: "destructive",
      });
      return;
    }

    // Check all password criteria
    if (!passwordValidation.minLength || 
        !passwordValidation.hasUppercase || 
        !passwordValidation.hasLowercase || 
        !passwordValidation.hasNumber || 
        !passwordValidation.hasSpecial) {
      toast({
        title: "Password does not meet requirements",
        description: "Please ensure your password meets all the listed security requirements.",
        variant: "destructive",
      });
      return;
    }
    
    signup.mutate({
      name: name,
      email: email,
      password: password,
      user_type: signupForm.userType
    });
  };

  const togglePasswordVisibility = () => {
    setPasswordVisible(!passwordVisible);
  };
  
  const handleBackToHome = () => {
    navigate('/');
  };

  const getPasswordStrengthLabel = () => {
    if (passwordStrength <= 20) return "Very Weak";
    if (passwordStrength <= 40) return "Weak";
    if (passwordStrength <= 60) return "Medium";
    if (passwordStrength <= 80) return "Strong";
    return "Very Strong";
  };
  
  const getPasswordStrengthColor = () => {
    if (passwordStrength <= 20) return "bg-red-500";
    if (passwordStrength <= 40) return "bg-orange-500";
    if (passwordStrength <= 60) return "bg-yellow-500";
    if (passwordStrength <= 80) return "bg-green-400";
    return "bg-green-600";
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center py-12 px-4">
        <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div>
          <button 
            onClick={handleBackToHome}
            className="mb-4 text-sm text-blue-500 hover:underline flex items-center"
          >
            ← Back to Home
          </button>
          <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
            {authForm === 'login' ? 'Sign in to your account' : 'Create a new account'}
          </h2>
        </div>
        <Card className="shadow-md">
          <CardContent className="p-6">
            {authForm === 'login' ? (
              <form className="space-y-6" onSubmit={handleLogin}>
                <div>
                  <Label htmlFor="email" className="block text-sm font-medium text-gray-700">
                    Email address
                  </Label>
                  <div className="mt-1">
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      className="shadow-sm focus:ring-indigo-500 focus:border-indigo-500 block w-full sm:text-sm border-gray-300 rounded-md"
                      placeholder="you@example.com"
                      value={loginForm.email}
                      onChange={handleLoginFormChange}
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="password" className="block text-sm font-medium text-gray-700">
                    Password
                  </Label>
                  <div className="mt-1 relative">
                    <Input
                      id="password"
                      name="password"
                      type={passwordVisible ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      className="shadow-sm focus:ring-indigo-500 focus:border-indigo-500 block w-full sm:text-sm border-gray-300 rounded-md pr-10"
                      value={loginForm.password}
                      onChange={handleLoginFormChange}
                    />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-sm"
                      onClick={togglePasswordVisibility}
                    >
                      {passwordVisible ? (
                        <EyeOff className="h-5 w-5 text-gray-400" />
                      ) : (
                        <Eye className="h-5 w-5 text-gray-400" />
                      )}
                    </button>
                  </div>
                </div>
                <div>
                  <Button 
                    type="submit" 
                    className="group relative w-full flex justify-center py-2 px-4 border border-transparent text-sm font-medium rounded-md text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
                    disabled={login.isPending}
                  >
                    {login.isPending ? 'Signing in...' : 'Sign in'}
                  </Button>
                </div>
              </form>
            ) : (
              <form className="space-y-6" onSubmit={handleSignup}>
                <div>
                  <Label htmlFor="name" className="block text-sm font-medium text-gray-700">
                    Name
                  </Label>
                  <div className="mt-1">
                    <Input
                      id="name"
                      name="name"
                      type="text"
                      required
                      className="shadow-sm focus:ring-indigo-500 focus:border-indigo-500 block w-full sm:text-sm border-gray-300 rounded-md"
                      placeholder="Your Name"
                      value={signupForm.name}
                      onChange={handleSignupFormChange}
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="email" className="block text-sm font-medium text-gray-700">
                    Email address
                  </Label>
                  <div className="mt-1">
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      className="shadow-sm focus:ring-indigo-500 focus:border-indigo-500 block w-full sm:text-sm border-gray-300 rounded-md"
                      placeholder="you@example.com"
                      value={signupForm.email}
                      onChange={handleSignupFormChange}
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="password" className="block text-sm font-medium text-gray-700">
                    Password
                  </Label>
                  <div className="mt-1 relative">
                    <Input
                      id="password"
                      name="password"
                      type={passwordVisible ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      className="shadow-sm focus:ring-indigo-500 focus:border-indigo-500 block w-full sm:text-sm border-gray-300 rounded-md pr-10"
                      value={signupForm.password}
                      onChange={handleSignupFormChange}
                    />
                    <button
                      type="button" 
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-sm"
                      onClick={togglePasswordVisibility}
                    >
                      {passwordVisible ? (
                        <EyeOff className="h-5 w-5 text-gray-400" />
                      ) : (
                        <Eye className="h-5 w-5 text-gray-400" />
                      )}
                    </button>
                  </div>
                  
                  {/* Password Strength Meter */}
                  {signupForm.password && (
                    <div className="mt-2 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-xs text-gray-500">Password Strength</span>
                        <span className="text-xs font-medium">{getPasswordStrengthLabel()}</span>
                      </div>
                      <Progress value={passwordStrength} className="h-1" 
                                indicatorClassName={getPasswordStrengthColor()} />
                      
                      {/* Password Requirements Checklist */}
                      <div className="mt-3">
                        <p className="text-xs text-gray-500 mb-2">Password requirements:</p>
                        <ul className="space-y-1 text-xs">
                          <li className="flex items-center">
                            {passwordValidation.minLength ? 
                              <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 text-green-500" /> : 
                              <AlertCircle className="h-3.5 w-3.5 mr-1.5 text-gray-400" />}
                            At least 8 characters
                          </li>
                          <li className="flex items-center">
                            {passwordValidation.hasUppercase ? 
                              <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 text-green-500" /> : 
                              <AlertCircle className="h-3.5 w-3.5 mr-1.5 text-gray-400" />}
                            At least one uppercase letter
                          </li>
                          <li className="flex items-center">
                            {passwordValidation.hasLowercase ? 
                              <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 text-green-500" /> : 
                              <AlertCircle className="h-3.5 w-3.5 mr-1.5 text-gray-400" />}
                            At least one lowercase letter
                          </li>
                          <li className="flex items-center">
                            {passwordValidation.hasNumber ? 
                              <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 text-green-500" /> : 
                              <AlertCircle className="h-3.5 w-3.5 mr-1.5 text-gray-400" />}
                            At least one number
                          </li>
                          <li className="flex items-center">
                            {passwordValidation.hasSpecial ? 
                              <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 text-green-500" /> : 
                              <AlertCircle className="h-3.5 w-3.5 mr-1.5 text-gray-400" />}
                            At least one special character
                          </li>
                        </ul>
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <Label htmlFor="userType" className="block text-sm font-medium text-gray-700">
                    Account Type
                  </Label>
                  <Select 
                    onValueChange={(value: 'general' | 'researcher') => 
                      setSignupForm({ ...signupForm, userType: value })
                    }
                    defaultValue={signupForm.userType}
                  >
                    <SelectTrigger className="w-[100%]">
                      <SelectValue placeholder="Select account type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="general">General</SelectItem>
                      <SelectItem value="researcher">Researcher</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Button 
                    type="submit" 
                    className="group relative w-full flex justify-center py-2 px-4 border border-transparent text-sm font-medium rounded-md text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
                    disabled={signup.isPending}
                  >
                    {signup.isPending ? 'Signing up...' : 'Sign up'}
                  </Button>
                </div>
              </form>
            )}
            <div className="mt-6">
              <Separator className="my-4" />
              <div className="text-sm text-center text-gray-500 mb-4">
                Password-based authentication only
              </div>
            </div>
          </CardContent>
        </Card>
        <div className="text-sm text-center">
          {authForm === 'login' ? (
            <>
              Don't have an account?{' '}
              <Link to="#" onClick={() => setAuthForm('signup')} className="font-medium text-indigo-600 hover:text-indigo-500">
                Sign up
              </Link>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <Link to="#" onClick={() => setAuthForm('login')} className="font-medium text-indigo-600 hover:text-indigo-500">
                Sign in
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default Auth;
