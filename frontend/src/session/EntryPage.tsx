import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';
import { BrandMark } from '../common/BrandMark';

interface EntryPageProps {
  title: string;
  /** What the title means for the person reading it. */
  explanation: ReactNode;
  /** What to do next. */
  children: ReactNode;
}

/** Takes the place of the app for people who may not use it (yet). */
export function EntryPage({ title, explanation, children }: EntryPageProps) {
  return (
    <Box
      component="main"
      sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 3 }}
    >
      <Box sx={{ width: '100%', maxWidth: 340, display: 'grid', gap: 3 }}>
        <BrandMark sx={{ fontSize: 44 }} />
        <Box sx={{ display: 'grid', gap: 1 }}>
          <Typography variant="h1">{title}</Typography>
          {explanation}
        </Box>
        {children}
      </Box>
    </Box>
  );
}
