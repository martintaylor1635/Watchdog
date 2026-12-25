import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { EntryPage } from './EntryPage';

export function SignInPage({ loginUrl }: { loginUrl: string }) {
  const failed =
    new URLSearchParams(location.search).get('sign_in') === 'failed';
  const next = failed ? '/' : location.pathname + location.search;
  return (
    <EntryPage
      title="Sign in to Watchdog"
      explanation={
        <Typography color="textSecondary">
          Your organisation&apos;s login page opens, then you return here.
        </Typography>
      }
    >
      {failed && (
        <Alert severity="error">
          Signing in did not work. Try again; if it keeps failing, the reason is
          in the Watchdog server&apos;s log.
        </Alert>
      )}
      <Button
        variant="contained"
        size="large"
        fullWidth
        href={`${loginUrl}?next=${encodeURIComponent(next)}`}
      >
        Sign in
      </Button>
    </EntryPage>
  );
}
