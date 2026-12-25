import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import type { Session } from '../api/types';
import { FONT_MONO } from '../theme';
import { EntryPage } from './EntryPage';

interface NoAccessPageProps {
  session: Session;
  onRetry: () => void;
}

/** For people who signed in but whom no administrator gave access. */
export function NoAccessPage({ session, onRetry }: NoAccessPageProps) {
  return (
    <EntryPage
      title="You have no access yet"
      explanation={
        <>
          <Typography color="textSecondary">
            You are signed in as {session.user?.name}. Ask a Watchdog
            administrator to add you, by your email address or this user ID:
          </Typography>
          <Typography sx={{ fontFamily: FONT_MONO, overflowWrap: 'anywhere' }}>
            {session.user?.id}
          </Typography>
        </>
      }
    >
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
    </EntryPage>
  );
}
