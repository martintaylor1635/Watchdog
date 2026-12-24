import IconButton from '@mui/material/IconButton';
import type { ReactNode } from 'react';
import { surface } from '../theme';

interface PictureButtonProps {
  label: string;
  /** For buttons that switch something on and off. */
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}

/** An icon button that stays readable on top of any picture. */
export function PictureButton({
  label,
  pressed,
  onClick,
  children,
}: PictureButtonProps) {
  return (
    <IconButton
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      sx={{
        color: 'common.white',
        bgcolor: surface.overPicture,
        backdropFilter: 'blur(8px)',
        '&:hover': { bgcolor: 'rgba(12, 13, 15, 0.85)' },
        '&[aria-pressed="false"]': { color: 'rgba(255, 255, 255, 0.55)' },
      }}
    >
      {children}
    </IconButton>
  );
}
