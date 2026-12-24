import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';
import { SignedInUser } from '../session/SignedInUser';
import { surface, WITH_SIDE_NAV } from '../theme';
import { MqttIndicator } from './MqttIndicator';

interface PageHeaderProps {
  title: string;
  /** Before the title, such as a way back. */
  leading?: ReactNode;
  /** Next to the title, such as a state. */
  detail?: ReactNode;
  actions?: ReactNode;
}

/**
 * The bar at the top of a page. On phones it stays in view and also holds what
 * the side navigation shows elsewhere: the connection and the signed-in user.
 */
export function PageHeader({
  title,
  leading,
  detail,
  actions,
}: PageHeaderProps) {
  return (
    <Box
      component="header"
      sx={{
        position: 'sticky',
        top: 0,
        zIndex: 'appBar',
        mx: 'calc(-1 * var(--page-gutter))',
        px: 'var(--page-gutter)',
        pt: 'env(safe-area-inset-top)',
        minHeight: 'calc(56px + env(safe-area-inset-top))',
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        bgcolor: surface.page,
        [WITH_SIDE_NAV]: { position: 'static' },
        '@media (min-width: 900px)': { minHeight: 72 },
      }}
    >
      {leading}
      <Typography variant="h1" noWrap>
        {title}
      </Typography>
      {detail}
      <Box sx={{ flex: 1 }} />
      {actions}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          [WITH_SIDE_NAV]: { display: 'none' },
        }}
      >
        <MqttIndicator />
        <SignedInUser />
      </Box>
    </Box>
  );
}
