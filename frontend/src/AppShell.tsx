import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import GridViewIcon from '@mui/icons-material/GridView';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import VideoSettingsIcon from '@mui/icons-material/VideoSettings';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import { NavLink, Outlet } from 'react-router';
import { MqttIndicator } from './common/MqttIndicator';
import { SignedInUser } from './session/SignedInUser';

const sections = [
  { to: '/', label: 'Live', Icon: GridViewIcon, end: true },
  { to: '/events', label: 'Events', Icon: EventNoteOutlinedIcon, end: false },
  { to: '/rules', label: 'Rules', Icon: NotificationsNoneIcon, end: false },
  { to: '/cameras', label: 'Cameras', Icon: VideoSettingsIcon, end: true },
] as const;

export function AppShell() {
  return (
    <>
      <AppBar position="sticky" color="default" elevation={0}>
        <Toolbar variant="dense" sx={{ gap: 0.5 }}>
          <Typography
            variant="subtitle1"
            component="span"
            sx={{
              fontWeight: 700,
              mr: 1.5,
              display: { xs: 'none', sm: 'block' },
            }}
          >
            Watchdog
          </Typography>
          <Box
            component="nav"
            aria-label="Main"
            sx={{ display: 'flex', gap: 0.5 }}
          >
            {sections.map(({ to, label, Icon, end }) => (
              <Button
                key={to}
                component={NavLink}
                to={to}
                end={end}
                color="inherit"
                size="small"
                startIcon={<Icon />}
                sx={{
                  color: 'text.secondary',
                  '&.active': {
                    color: 'text.primary',
                    bgcolor: 'action.selected',
                  },
                  minWidth: 0,
                  px: { xs: 1, sm: 1.25 },
                  // Phones have no room for icons next to four labels.
                  '& .MuiButton-startIcon': {
                    display: { xs: 'none', sm: 'inherit' },
                  },
                }}
              >
                {label}
              </Button>
            ))}
          </Box>
          <Box sx={{ flex: 1 }} />
          <MqttIndicator />
          <SignedInUser />
        </Toolbar>
      </AppBar>
      <Box
        component="main"
        sx={{ p: { xs: 1.5, sm: 2 }, maxWidth: 2400, mx: 'auto' }}
      >
        <Outlet />
      </Box>
    </>
  );
}
