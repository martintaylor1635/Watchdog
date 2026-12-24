import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { CameraView } from '../../api/types';
import { DetectionList } from '../DetectionList';
import { RecentEvents } from '../RecentEvents';
import type { StreamView } from '../useFrameStream';
import { SPLIT_VIEW } from './layout';

interface CameraDetailsProps {
  camera: CameraView;
  /** Null while the picture is not live, which hides what is in it. */
  liveView: StreamView | null;
  /** The picture covers the details, so they must not take the focus. */
  covered: boolean;
}

/** What the camera sees and saw: beside the picture, or below it. */
export function CameraDetails({
  camera,
  liveView,
  covered,
}: CameraDetailsProps) {
  return (
    <Box
      component="aside"
      aria-label="Details"
      inert={covered}
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: '2fr 3fr' },
        alignContent: 'start',
        columnGap: 5,
        rowGap: 3,
        px: 'var(--page-gutter)',
        py: 2.5,
        borderTop: 1,
        borderColor: 'divider',
        [SPLIT_VIEW]: {
          gridTemplateColumns: 'minmax(0, 1fr)',
          borderTop: 0,
          borderLeft: 1,
          borderColor: 'divider',
          overflowY: 'auto',
        },
      }}
    >
      <section aria-labelledby="in-view-heading">
        <Box
          sx={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: 1,
          }}
        >
          <Typography id="in-view-heading" variant="h2">
            In view now
          </Typography>
          {liveView && <StreamFigures view={liveView} />}
        </Box>
        <DetectionList
          key={camera.id}
          detections={liveView ? liveView.detections : null}
        />
      </section>
      <RecentEvents key={camera.id} camera={camera} />
    </Box>
  );
}

function StreamFigures({ view: { fps, inferenceMs } }: { view: StreamView }) {
  if (fps === null || inferenceMs === null) return null;
  return (
    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
      {fps.toFixed(1)} fps · {Math.round(inferenceMs)} ms detection
    </Typography>
  );
}
