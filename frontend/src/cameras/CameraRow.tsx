import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { Link as RouterLink } from 'react-router';
import { api } from '../api/client';
import type { CameraView } from '../api/types';
import { CameraStateChip } from '../common/CameraStateChip';
import { confidenceText } from '../common/detectionDisplay';
import { EditableListItem } from '../common/EditableListItem';
import { EnabledSwitch } from '../common/EnabledSwitch';
import { WordList } from '../common/WordList';
import { useCameraStatus } from '../updates/UpdatesProvider';
import { FONT_MONO } from '../theme';

interface CameraRowProps {
  camera: CameraView;
  onChanged: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function CameraRow({
  camera,
  onChanged,
  onEdit,
  onDelete,
}: CameraRowProps) {
  const status = useCameraStatus(camera);
  return (
    <EditableListItem
      name={camera.name}
      onEdit={onEdit}
      onDelete={onDelete}
      heading={
        <>
          <Link
            component={RouterLink}
            to={`/cameras/${encodeURIComponent(camera.id)}`}
            variant="subtitle1"
            underline="hover"
            color="textPrimary"
            sx={{
              display: 'block',
              overflowWrap: 'anywhere',
              // Taller to press than it looks.
              py: 1,
              my: -1,
            }}
          >
            {camera.name}
          </Link>
          <CameraStateChip state={status.state} />
        </>
      }
      enabledSwitch={
        <EnabledSwitch
          name={camera.name}
          enabled={camera.enabled}
          save={(enabled) => api.updateCamera(camera.id, { enabled })}
          onSettled={onChanged}
        />
      }
    >
      {status.state === 'error' && status.message && (
        <Typography
          color="error"
          sx={{ mb: 1, maxWidth: '72ch', overflowWrap: 'anywhere' }}
        >
          {status.message}
        </Typography>
      )}
      <CameraFacts camera={camera} />
    </EditableListItem>
  );
}

function CameraFacts({ camera }: { camera: CameraView }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { md: 'minmax(0, 3fr) minmax(0, 2fr)' },
        columnGap: 3,
        rowGap: 0.25,
      }}
    >
      <div>
        <Typography>
          Detects{' '}
          {camera.labels.length ? (
            <WordList items={camera.labels} joinedBy="and" />
          ) : (
            'everything it recognises'
          )}
          {camera.anpr && ', reads number plates'}
        </Typography>
        <Typography
          variant="body2"
          color="textSecondary"
          // On phones the form has these, so that more cameras fit.
          sx={{ display: { xs: 'none', sm: 'block' } }}
        >
          At least {confidenceText(camera.confidence)} sure, up to{' '}
          {camera.max_fps} frames per second
        </Typography>
      </div>
      <Typography
        variant="body2"
        color="textSecondary"
        noWrap
        sx={{ fontFamily: FONT_MONO, lineHeight: { md: '1.40625rem' } }}
      >
        {streamAddress(camera.url)}
      </Typography>
    </Box>
  );
}

/** The part of an RTSP URL that tells cameras apart. */
function streamAddress(url: string): string {
  return url.replace(/^rtsps?:\/\/([^/]*@)?/i, '');
}
