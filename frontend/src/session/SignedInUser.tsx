import LogoutIcon from '@mui/icons-material/Logout';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { WITH_SIDE_NAV } from '../theme';
import { useSession } from './SessionProvider';

/** The user's name and a way out; nothing when Watchdog has no login. */
export function SignedInUser() {
  const { user, logout_url: logoutUrl } = useSession();
  if (!user || !logoutUrl) return null;
  return (
    // A form, because signing out navigates to the identity provider.
    <Box
      component="form"
      method="post"
      action={logoutUrl}
      sx={{
        display: 'flex',
        alignItems: 'center',
        [WITH_SIDE_NAV]: { flexDirection: 'column' },
      }}
    >
      <Tooltip title={`Sign out ${user.name}`} placement="right">
        <IconButton type="submit" color="inherit" aria-label="Sign out">
          <LogoutIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Typography
        variant="caption"
        color="text.secondary"
        noWrap
        sx={{
          maxWidth: 64,
          // Phones have no room for it next to the page title.
          '@media (max-width: 899.95px)': { display: 'none' },
        }}
      >
        {user.name}
      </Typography>
    </Box>
  );
}
