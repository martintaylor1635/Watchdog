import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { BrandMark } from '../common/BrandMark';

export function SignInPage({ loginUrl }: { loginUrl: string }) {
  const failed =
    new URLSearchParams(location.search).get('sign_in') === 'failed';
  const next = failed ? '/' : location.pathname + location.search;
  return (
    <Box
      component="main"
      sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 3 }}
    >
      <Box sx={{ width: '100%', maxWidth: 340, display: 'grid', gap: 3 }}>
        <BrandMark sx={{ fontSize: 44 }} />
        <Box sx={{ display: 'grid', gap: 1 }}>
          <Typography variant="h1">Sign in to Watchdog</Typography>
          <Typography color="text.secondary">
            Your organisation&apos;s login page opens, then you return here.
          </Typography>
        </Box>
        {failed && (
          <Alert severity="error">
            Signing in did not work. Try again; if it keeps failing, the reason
            is in the Watchdog server&apos;s log.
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
      </Box>
    </Box>
  );
}
