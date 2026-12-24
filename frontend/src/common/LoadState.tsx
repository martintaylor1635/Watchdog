import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import LinearProgress from '@mui/material/LinearProgress';

interface LoadStateProps {
  error: string | null;
  onRetry: () => void;
}

/** What to show in place of data that has not loaded (yet). */
export function LoadState({ error, onRetry }: LoadStateProps) {
  if (!error) return <LinearProgress aria-label="Loading" />;
  return (
    <Alert
      severity="error"
      action={
        <Button color="inherit" size="small" onClick={onRetry}>
          Retry
        </Button>
      }
    >
      {error}
    </Alert>
  );
}
