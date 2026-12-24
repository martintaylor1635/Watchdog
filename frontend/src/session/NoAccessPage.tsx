import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import type { Session } from '../api/types';
import { BrandMark } from '../common/BrandMark';
import { FONT_MONO } from '../theme';

interface NoAccessPageProps {
  session: Session;
  onRetry: () => void;
}

/** For people who signed in but whom no administrator gave access. */
export function NoAccessPage({ session, onRetry }: NoAccessPageProps) {
  return (
    <Box
      component="main"
      sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 3 }}
    >
      <Box sx={{ width: '100%', maxWidth: 340, display: 'grid', gap: 3 }}>
        <BrandMark sx={{ fontSize: 44 }} />
        <Box sx={{ display: 'grid', gap: 1 }}>
          <Typography variant="h1">You have no access yet</Typography>
          <Typography color="textSecondary">
            You are signed in as {session.user?.name}. Ask a Watchdog
            administrator to add you, by your email address or this user ID:
          </Typography>
          <Typography sx={{ fontFamily: FONT_MONO, overflowWrap: 'anywhere' }}>
            {session.user?.id}
          </Typography>
        </Box>
        <Button variant="contained" size="large" fullWidth onClick={onRetry}>
          Check again
        </Button>
        {session.logout_url && (
          // A form, because signing out navigates to the identity provider.
          <form method="post" action={session.logout_url}>
            <Button type="submit" variant="outlined" size="large" fullWidth>
              Sign out
            </Button>
          </form>
        )}
      </Box>
    </Box>
  );
}
