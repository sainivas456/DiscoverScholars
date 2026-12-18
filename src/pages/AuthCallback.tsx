
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

const AuthCallback: React.FC = () => {
  const [error, setError] = useState<string | null>(null);
  const { provider } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { orcidLogin } = useAuth();

  useEffect(() => {
    const processCallback = async () => {
      try {
        // Get code from URL query params
        const queryParams = new URLSearchParams(location.search);
        const code = queryParams.get('code');

        if (!code) {
          throw new Error('No authorization code found in the URL.');
        }

        // Get the redirect URI based on current location
        const redirectUri = `${window.location.origin}/auth/${provider}`;
        console.log(`Processing ${provider} callback with code: ${code}`);
        console.log(`Redirect URI: ${redirectUri}`);

        // Process based on provider type
        if (provider === 'orcid') {
          // Use the orcidLogin mutation
          await orcidLogin.mutateAsync({ code, redirectUri });
        } else if (provider === 'github') {
          // Currently not implemented - future feature
          throw new Error('GitHub authentication is not yet implemented');
        } else {
          throw new Error(`Unsupported authentication provider: ${provider}`);
        }
      } catch (err: any) {
        console.error('Authentication callback error:', err);
        setError(err.message || 'Authentication failed. Please try again.');
        setTimeout(() => navigate('/auth'), 3000);
      }
    };

    processCallback();
  }, [location.search, navigate, provider, orcidLogin]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-full max-w-md p-8 space-y-8 bg-white rounded-xl shadow-md">
        {error ? (
          <div className="text-center">
            <h2 className="text-2xl font-bold text-red-600 mb-2">Authentication Error</h2>
            <p className="mb-4 text-gray-600">{error}</p>
            <p className="text-sm text-gray-500">Redirecting to login page...</p>
          </div>
        ) : (
          <div className="text-center">
            <h2 className="text-2xl font-bold text-blue-600 mb-6">Authenticating...</h2>
            <div className="flex justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
            </div>
            <p className="mt-4 text-gray-600">
              Please wait while we complete your authentication process...
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default AuthCallback;
