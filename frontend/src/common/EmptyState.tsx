import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  /** The next step, usually a button. */
  action?: ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        py: { xs: 8, md: 14 },
        px: 2,
      }}
    >
      <Box
        aria-hidden
        sx={{
          display: 'grid',
          placeItems: 'center',
          width: 56,
          height: 56,
          mb: 2.5,
          borderRadius: 1.5,
          bgcolor: 'action.hover',
          color: 'text.secondary',
          '& > svg': { fontSize: 28 },
        }}
      >
        {icon}
      </Box>
      <Typography variant="h2" sx={{ fontSize: '1.125rem' }}>
        {title}
      </Typography>
      <Typography
        color="textSecondary"
        sx={{
          mt: 0.75,
          maxWidth: 400,
          textWrap: 'balance',
          overflowWrap: 'anywhere',
        }}
      >
        {description}
      </Typography>
      {action && <Box sx={{ mt: 3 }}>{action}</Box>}
    </Box>
  );
}
