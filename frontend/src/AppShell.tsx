import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import GridViewIcon from '@mui/icons-material/GridView';
import HistoryIcon from '@mui/icons-material/History';
import PeopleOutlinedIcon from '@mui/icons-material/PeopleOutlined';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import { NavLink, Outlet } from 'react-router';
import { BrandMark } from './common/BrandMark';
import { MqttIndicator } from './common/MqttIndicator';
import { useSession } from './session/SessionProvider';
import { SignedInUser } from './session/SignedInUser';
import { LANDSCAPE_PHONE, surface, WITH_SIDE_NAV } from './theme';

const viewerSections = [
  { to: '/', label: 'Live', Icon: GridViewIcon, end: true },
  { to: '/events', label: 'Events', Icon: HistoryIcon, end: false },
] as const;

const adminSections = [
  ...viewerSections,
  { to: '/rules', label: 'Rules', Icon: NotificationsNoneIcon, end: false },
  { to: '/cameras', label: 'Cameras', Icon: VideocamOutlinedIcon, end: true },
] as const;

const usersSection = {
  to: '/users',
  label: 'Users',
  Icon: PeopleOutlinedIcon,
  end: false,
} as const;

type Section = (typeof adminSections)[number] | typeof usersSection;

function useSections(): readonly Section[] {
  const { role, login_url: loginUrl } = useSession();
  if (role !== 'admin') return viewerSections;
  // Without a login there is nobody to tell apart.
  return loginUrl ? [...adminSections, usersSection] : adminSections;
}

const SIDE_NAV_WIDTH = '76px';
const BOTTOM_NAV_HEIGHT = '58px';

/**
 * Navigation along the bottom on phones, where thumbs reach it, and on the left
 * elsewhere, where pictures need the height more than the width. The CSS
 * variables tell pages how much of the window it takes.
 */
export function AppShell() {
  return (
    <Box
      sx={{
        '--side-nav': '0px',
        '--bottom-nav': `calc(${BOTTOM_NAV_HEIGHT} + env(safe-area-inset-bottom))`,
        [WITH_SIDE_NAV]: {
          '--side-nav': `calc(${SIDE_NAV_WIDTH} + env(safe-area-inset-left))`,
          '--bottom-nav': '0px',
        },
        pl: 'var(--side-nav)',
        pb: 'var(--bottom-nav)',
      }}
    >
      <Navigation />
      <Box
        component="main"
        sx={{
          px: 'var(--page-gutter)',
          pb: 'var(--page-gutter)',
          '--page-gutter': { xs: '16px', md: '24px' },
        }}
      >
        <Outlet />
      </Box>
    </Box>
  );
}

function Navigation() {
  const sections = useSections();
  return (
    <Box
      sx={{
        position: 'fixed',
        zIndex: 'appBar',
        inset: 'auto 0 0 0',
        height: 'var(--bottom-nav)',
        pb: 'env(safe-area-inset-bottom)',
        display: 'flex',
        bgcolor: surface.card,
        borderTop: 1,
        borderColor: 'divider',
        [WITH_SIDE_NAV]: {
          inset: '0 auto 0 0',
          width: 'var(--side-nav)',
          height: 'auto',
          pl: 'env(safe-area-inset-left)',
          pb: 1.5,
          flexDirection: 'column',
          alignItems: 'center',
          gap: 1,
          borderTop: 0,
          borderRight: 1,
          borderColor: 'divider',
          overflowY: 'auto',
        },
      }}
    >
      <Box
        sx={{
          display: 'none',
          placeItems: 'center',
          height: 72,
          flexShrink: 0,
          [WITH_SIDE_NAV]: { display: 'grid' },
          [LANDSCAPE_PHONE]: { display: 'none' },
        }}
      >
        <BrandMark titleAccess="Watchdog" sx={{ fontSize: 28 }} />
      </Box>
      <Box
        component="nav"
        aria-label="Main"
        sx={{
          flex: 1,
          display: 'flex',
          [WITH_SIDE_NAV]: { flexDirection: 'column', gap: 0.5 },
          [LANDSCAPE_PHONE]: { pt: 1 },
        }}
      >
        {sections.map((section) => (
          <SectionLink key={section.to} {...section} />
        ))}
      </Box>
      <Box
        sx={{
          display: 'none',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 0.5,
          [WITH_SIDE_NAV]: { display: 'flex' },
        }}
      >
        <MqttIndicator />
        <SignedInUser />
      </Box>
    </Box>
  );
}

function SectionLink({ to, label, Icon, end }: Section) {
  return (
    <ButtonBase
      component={NavLink}
      to={to}
      end={end}
      sx={{
        flex: 1,
        flexDirection: 'column',
        gap: '3px',
        color: 'text.secondary',
        typography: 'caption',
        fontWeight: 500,
        '& svg': { fontSize: 23 },
        '&:hover, &.active': { color: 'text.primary' },
        '&:focus-visible': { outlineOffset: -2 },
        [WITH_SIDE_NAV]: {
          flex: 'none',
          width: 60,
          height: 56,
          borderRadius: 1,
          '&:hover': { bgcolor: 'action.hover' },
          '&.active': { bgcolor: 'action.selected' },
        },
        [LANDSCAPE_PHONE]: { height: 52 },
      }}
    >
      <Icon />
      {label}
    </ButtonBase>
  );
}
