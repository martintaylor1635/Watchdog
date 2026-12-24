import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useId, type ReactNode } from 'react';

/** Fields of a form that belong together, under a short title. */
export function FormSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <Stack
      component="section"
      aria-labelledby={titleId}
      spacing={2.5}
      sx={{
        '& + &': { mt: 3.5, pt: 3, borderTop: 1, borderColor: 'divider' },
      }}
    >
      <Typography id={titleId} component="h3" variant="h2">
        {title}
      </Typography>
      {children}
    </Stack>
  );
}
