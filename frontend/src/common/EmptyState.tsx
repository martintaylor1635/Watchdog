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
        gap: 1.5,
        py: 8,
        px: 2,
        color: 'text.secondary',
        '& > svg': { fontSize: 56 },
      }}
    >
      {icon}
      <Typography variant="h6" component="h2" sx={{ color: 'text.primary' }}>
        {title}
      </Typography>
      <Typography sx={{ maxWidth: 420 }}>{description}</Typography>
      {action}
    </Box>
  );
}
