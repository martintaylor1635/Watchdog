import CloseIcon from '@mui/icons-material/Close';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Link as RouterLink } from 'react-router';
import type { Event } from '../api/types';
import { confidenceText } from '../common/detectionDisplay';
import { exactTime } from '../common/formatTime';
import { LabelChip } from '../common/LabelChip';
import { PlateText } from './PlateText';
import { SnapshotView } from './SnapshotView';

export function EventDialog({
  event,
  onClose,
}: {
  event: Event;
  onClose: () => void;
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const { detection } = event;
  return (
    <Dialog
      open
      fullWidth
      maxWidth="lg"
      fullScreen={fullScreen}
      onClose={onClose}
      aria-labelledby="event-dialog-title"
    >
      <DialogTitle id="event-dialog-title" sx={{ pr: 7 }}>
        {detection.label} at {event.camera_name}
      </DialogTitle>
      <IconButton
        aria-label="Close"
        onClick={onClose}
        sx={{ position: 'absolute', right: 8, top: 8 }}
      >
        <CloseIcon />
      </IconButton>
      <DialogContent>
        <SnapshotView event={event} />
        <Stack
          direction="row"
          spacing={1.5}
          sx={{ mt: 2, alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}
        >
          <LabelChip label={detection.label} />
          {detection.plate && <PlateText plate={detection.plate} large />}
          <Typography>
            {confidenceText(detection.confidence)} confidence
          </Typography>
        </Stack>
        <Typography sx={{ mt: 1 }}>
          <time dateTime={event.occurred_at}>
            {exactTime(event.occurred_at)}
          </time>
        </Typography>
        <Typography color="text.secondary">
          Rule “{event.rule_name}” ·{' '}
          <Link
            component={RouterLink}
            to={`/cameras/${encodeURIComponent(event.camera_id)}`}
          >
            Watch {event.camera_name} live
          </Link>
        </Typography>
      </DialogContent>
    </Dialog>
  );
}
