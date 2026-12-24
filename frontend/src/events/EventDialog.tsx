import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router';
import type { Event } from '../api/types';
import { confidenceText, labelText } from '../common/detectionDisplay';
import { exactTime } from '../common/formatTime';
import { LabelChip } from '../common/LabelChip';
import { LANDSCAPE_PHONE, TOUCH_TARGET, WITH_SIDE_NAV } from '../theme';
import { PlateText } from './PlateText';
import { SnapshotView } from './SnapshotView';
import { useSwipe } from './useSwipe';

interface EventDialogProps {
  event: Event;
  /** The list, newest first, that the previous and next event come from. */
  events: Event[];
  onShow: (event: Event) => void;
  onClose: () => void;
}

/**
 * One event large, filling the window: the picture above the details, or next
 * to them where the window is wide.
 */
export function EventDialog({
  event,
  events,
  onShow,
  onClose,
}: EventDialogProps) {
  const titleId = useId();
  const position = events.findIndex((listed) => listed.id === event.id);
  // An event that has left the list has no neighbours.
  const newer = position > 0 ? events[position - 1] : undefined;
  const older = position >= 0 ? events[position + 1] : undefined;
  const showNewer = () => {
    if (newer) onShow(newer);
  };
  const showOlder = () => {
    if (older) onShow(older);
  };
  const swipe = useSwipe(showOlder, showNewer);
  const onKeyDown = ({ key }: KeyboardEvent) => {
    if (key === 'ArrowLeft') showNewer();
    if (key === 'ArrowRight') showOlder();
  };

  return (
    <Dialog
      open
      fullScreen
      onClose={onClose}
      onKeyDown={onKeyDown}
      aria-labelledby={titleId}
    >
      <Box sx={layoutStyle} {...swipe}>
        <Box sx={titleBarStyle}>
          <Typography id={titleId} variant="h2" noWrap sx={{ flex: 1 }}>
            {labelText(event.detection.label)} at {event.camera_name}
          </Typography>
          <IconButton aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </Box>
        <Box sx={pictureAreaStyle}>
          <SnapshotView event={event} />
        </Box>
        <EventDetails event={event} />
        <Box sx={neighboursStyle}>
          <Button
            variant="outlined"
            startIcon={<ChevronLeftIcon />}
            aria-disabled={!newer}
            onClick={showNewer}
          >
            Newer
          </Button>
          <Button
            variant="outlined"
            endIcon={<ChevronRightIcon />}
            aria-disabled={!older}
            onClick={showOlder}
          >
            Older
          </Button>
        </Box>
      </Box>
    </Dialog>
  );
}

function EventDetails({ event }: { event: Event }) {
  const { detection } = event;
  return (
    <Box
      sx={{
        gridArea: 'details',
        overflowY: 'auto',
        p: 2,
        pt: 1.5,
        [WITH_SIDE_NAV]: { pt: 0.5 },
      }}
    >
      {detection.plate && (
        <Box sx={{ mb: 2 }}>
          <PlateText plate={detection.plate} large />
        </Box>
      )}
      <Box component="dl" sx={{ m: 0, display: 'grid', gap: 1.5 }}>
        <Detail name="Time">
          <time dateTime={event.occurred_at}>
            {exactTime(event.occurred_at)}
          </time>
        </Detail>
        <Detail name="Detected">
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pt: 0.25 }}>
            <LabelChip label={detection.label} />
            {confidenceText(detection.confidence)} confidence
          </Box>
        </Detail>
        <Detail name="Rule">{event.rule_name}</Detail>
      </Box>
      <Button
        component={RouterLink}
        to={`/cameras/${encodeURIComponent(event.camera_id)}`}
        variant="outlined"
        startIcon={<VideocamOutlinedIcon />}
        sx={{ mt: 2.5, minHeight: TOUCH_TARGET }}
      >
        Watch {event.camera_name} live
      </Button>
    </Box>
  );
}

function Detail({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <Typography
        component="dt"
        variant="body2"
        sx={{ color: 'text.secondary' }}
      >
        {name}
      </Typography>
      <Typography component="dd" sx={{ m: 0 }}>
        {children}
      </Typography>
    </div>
  );
}

const layoutStyle = {
  height: '100%',
  display: 'grid',
  gridTemplate: `
    "title" auto
    "picture" auto
    "details" minmax(0, 1fr)
    "neighbours" auto / minmax(0, 1fr)`,
  pt: 'env(safe-area-inset-top)',
  pb: 'env(safe-area-inset-bottom)',
  // Sideways swipes are ours; scrolling and zooming stay with the browser.
  touchAction: 'pan-y pinch-zoom',
  '--snapshot-max-height': '56dvh',
  [WITH_SIDE_NAV]: {
    gridTemplate: `
      "picture title" auto
      "picture details" minmax(0, 1fr)
      "picture neighbours" auto / minmax(0, 1fr) 360px`,
    pl: 'env(safe-area-inset-left)',
    pr: 'env(safe-area-inset-right)',
    '--snapshot-max-height': 'calc(100dvh - 48px)',
  },
  [LANDSCAPE_PHONE]: {
    gridTemplateColumns: 'minmax(0, 1fr) 280px',
    '--snapshot-max-height': '100dvh',
  },
} as const;

const titleBarStyle = {
  gridArea: 'title',
  display: 'flex',
  alignItems: 'center',
  gap: 1,
  minHeight: 56,
  pl: 2,
  pr: 0.75,
} as const;

const pictureAreaStyle = {
  gridArea: 'picture',
  display: 'grid',
  placeItems: 'center',
  bgcolor: 'background.default',
  [WITH_SIDE_NAV]: { p: 3 },
  [LANDSCAPE_PHONE]: { p: 0 },
} as const;

const neighboursStyle = {
  gridArea: 'neighbours',
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 1,
  px: 2,
  py: 1.25,
  borderTop: 1,
  borderColor: 'divider',
  '& .MuiButton-root': { minHeight: TOUCH_TARGET },
  // Really disabling the focused button would lose the focus, and with it the
  // arrow and Escape keys.
  '& [aria-disabled="true"]': { color: 'text.disabled', cursor: 'default' },
} as const;
