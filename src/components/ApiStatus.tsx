
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

type ApiStatusProps = {
  status: 'loading' | 'success' | 'error';
  message?: string;
};

export const ApiStatus = ({ status, message }: ApiStatusProps) => {
  const statusConfig = {
    loading: {
      icon: Loader2,
      title: 'Loading...',
      variant: 'default' as const
    },
    success: {
      icon: CheckCircle2,
      title: 'Success',
      variant: 'default' as const
    },
    error: {
      icon: AlertCircle,
      title: 'Error',
      variant: 'destructive' as const
    }
  };

  const config = statusConfig[status];

  return (
    <Alert variant={config.variant}>
      <config.icon className="h-4 w-4" />
      <AlertTitle>{config.title}</AlertTitle>
      {message && <AlertDescription>{message}</AlertDescription>}
    </Alert>
  );
};
