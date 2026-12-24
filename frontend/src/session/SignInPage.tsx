import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { EmptyState } from '../common/EmptyState';

export function SignInPage({ loginUrl }: { loginUrl: string }) {
  const failed =
    new URLSearchParams(location.search).get('sign_in') === 'failed';
  const next = failed ? '/' : location.pathname + location.search;
  return (
    <Box component="main" sx={{ maxWidth: 480, mx: 'auto', p: 2 }}>
      <EmptyState
        icon={<LockOutlinedIcon />}
        title="Sign in to Watchdog"
        description="Your organisation's login page opens, then you return here."
        action={
          <Button
            variant="contained"
            href={`${loginUrl}?next=${encodeURIComponent(next)}`}
          >
            Sign in
          </Button>
        }
      />
      {failed && (
        <Alert severity="error">
          Signing in did not work. Try again; if it keeps failing, the reason is
          in the Watchdog server&apos;s log.
        </Alert>
      )}
    </Box>
  );
}
