import CloudOffIcon from '@mui/icons-material/CloudOffOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import { keyframes } from '@mui/material/styles';
import { EmptyState } from './EmptyState';

const appear = keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

interface LoadStateProps {
  error: string | null;
  onRetry: () => void;
}

/** What to show in place of data that has not loaded (yet). */
export function LoadState({ error, onRetry }: LoadStateProps) {
  if (!error) return <Loading />;
  return (
    <Box role="alert">
      <EmptyState
        icon={<CloudOffIcon />}
        title="Could not load this"
        description={error}
        action={
          <Button variant="outlined" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    </Box>
  );
}

/** Appears late, so that a fast answer does not make the page flash. */
function Loading() {
  return (
    <Box
      sx={{
        display: 'grid',
        placeItems: 'center',
        py: { xs: 10, md: 16 },
        animation: `${appear} 200ms 400ms both`,
      }}
    >
      <CircularProgress
        aria-label="Loading"
        size={28}
        sx={{ color: 'text.secondary' }}
      />
    </Box>
  );
}
