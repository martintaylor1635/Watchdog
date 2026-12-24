import List from '@mui/material/List';
import Paper from '@mui/material/Paper';
import type { ReactNode } from 'react';

/** Holds EditableListItems; edge to edge on phones, a card elsewhere. */
export function EditableList({ children }: { children: ReactNode }) {
  return (
    <Paper
      variant="outlined"
      sx={{
        mx: { xs: 'calc(-1 * var(--page-gutter))', sm: 0 },
        borderWidth: { xs: '1px 0', sm: 1 },
        borderRadius: { xs: 0, sm: 1 },
      }}
    >
      <List disablePadding>{children}</List>
    </Paper>
  );
}
