import LogoutIcon from '@mui/icons-material/Logout';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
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
      sx={{ display: 'flex', alignItems: 'center', gap: 0.5, ml: 1 }}
    >
      <Typography
        variant="caption"
        noWrap
        sx={{ maxWidth: 160, display: { xs: 'none', sm: 'block' } }}
      >
        {user.name}
      </Typography>
      <Tooltip title={`Sign out ${user.name}`}>
        <IconButton
          type="submit"
          size="small"
          color="inherit"
          aria-label="Sign out"
        >
          <LogoutIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </Box>
  );
}
