import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlineOutlined';
import SyncIcon from '@mui/icons-material/Sync';
import VideocamIcon from '@mui/icons-material/Videocam';
import VideocamOffIcon from '@mui/icons-material/VideocamOff';
import Chip from '@mui/material/Chip';
import type { CameraState } from '../api/types';

const appearance = {
  online: { text: 'Online', color: 'success', Icon: VideocamIcon },
  connecting: { text: 'Connecting', color: 'warning', Icon: SyncIcon },
  error: { text: 'Error', color: 'error', Icon: ErrorOutlineIcon },
  disabled: { text: 'Disabled', color: 'default', Icon: VideocamOffIcon },
} as const;

export function CameraStateChip({ state }: { state: CameraState }) {
  const { text, color, Icon } = appearance[state];
  return (
    <Chip
      size="small"
      variant="outlined"
      color={color}
      icon={<Icon />}
      label={text}
      sx={{ bgcolor: 'rgba(0, 0, 0, 0.55)' }}
    />
  );
}
