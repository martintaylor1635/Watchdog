import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { Link as RouterLink } from 'react-router';
import type { CameraView } from '../api/types';
import { CameraStateChip } from '../common/CameraStateChip';
import { EditableListItem } from '../common/EditableListItem';
import { useCameraStatus } from '../updates/UpdatesProvider';
import { FONT_MONO } from '../theme';

interface CameraRowProps {
  camera: CameraView;
  onEdit: () => void;
  onDelete: () => void;
}

export function CameraRow({ camera, onEdit, onDelete }: CameraRowProps) {
  const status = useCameraStatus(camera);
  const details = [
    camera.models.join(', '),
    camera.labels.length ? camera.labels.join(', ') : 'all labels',
    `${camera.max_fps} fps max`,
    camera.anpr ? 'plates read' : null,
  ].filter(Boolean);
  return (
    <EditableListItem name={camera.name} onEdit={onEdit} onDelete={onDelete}>
      <Stack spacing={0.5} sx={{ minWidth: 0 }}>
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}
        >
          <Link
            component={RouterLink}
            to={`/cameras/${encodeURIComponent(camera.id)}`}
            variant="subtitle1"
            underline="hover"
            color="textPrimary"
          >
            {camera.name}
          </Link>
          <CameraStateChip state={status.state} />
        </Stack>
        {status.state === 'error' && status.message && (
          <Typography variant="body2" color="error">
            {status.message}
          </Typography>
        )}
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{
            fontFamily: FONT_MONO,
            fontSize: '0.8125rem',
            wordBreak: 'break-all',
          }}
        >
          {camera.url}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {details.join(' · ')}
        </Typography>
      </Stack>
    </EditableListItem>
  );
}
