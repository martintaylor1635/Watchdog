import Box from '@mui/material/Box';
import { useTheme, type SxProps, type Theme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useId } from 'react';
import type { Event } from '../api/types';
import { clockTime, dayName } from '../common/formatTime';
import { WITH_SIDE_NAV } from '../theme';
import { EventCard } from './EventCard';
import { EventDialog } from './EventDialog';
import { EventRow } from './EventRow';
import { useOpenedEvent } from './useOpenedEvent';

/** Newest first: rows on phones, a grid of pictures where there is room. */
export const timelineItemsStyle = {
  m: 0,
  p: 0,
  listStyle: 'none',
  mx: { xs: 'calc(-1 * var(--page-gutter))', sm: 0 },
  bgcolor: { xs: 'background.paper', sm: 'transparent' },
  '--row-inset': 'var(--page-gutter)',
  display: { sm: 'grid' },
  gap: { sm: 1.5, md: 2 },
  gridTemplateColumns: {
    sm: 'repeat(auto-fill, minmax(230px, 1fr))',
    md: 'repeat(auto-fill, minmax(270px, 1fr))',
    xl: 'repeat(auto-fill, minmax(330px, 1fr))',
  },
} satisfies SxProps<Theme>;

/** Events newest first under the day they happened; one opens large. */
export function EventTimeline({ events }: { events: Event[] }) {
  const { openedEvent, show, close } = useOpenedEvent(events);
  return (
    <>
      {groupByDay(events).map(({ day, events: eventsOfDay }) => (
        <Day key={day} day={day} events={eventsOfDay} onOpen={show} />
      ))}
      {openedEvent && (
        <EventDialog
          event={openedEvent}
          events={events}
          onShow={show}
          onClose={close}
        />
      )}
    </>
  );
}

interface DayEvents {
  day: string;
  events: Event[];
}

function groupByDay(events: Event[]): DayEvents[] {
  const days = new Map<string, Event[]>();
  for (const event of events) {
    const day = dayName(event.occurred_at);
    const eventsOfDay = days.get(day);
    if (eventsOfDay) eventsOfDay.push(event);
    else days.set(day, [event]);
  }
  return [...days].map(([day, eventsOfDay]) => ({ day, events: eventsOfDay }));
}

function Day({
  day,
  events,
  onOpen,
}: DayEvents & { onOpen: (event: Event) => void }) {
  const headingId = useId();
  const theme = useTheme();
  const asRows = useMediaQuery(theme.breakpoints.down('sm'));
  return (
    <section aria-labelledby={headingId}>
      <DayHeading id={headingId}>{day}</DayHeading>
      <Box component="ul" sx={timelineItemsStyle}>
        {events.map((event) => {
          const open = () => {
            onOpen(event);
          };
          return asRows ? (
            <EventRow
              key={event.id}
              event={event}
              time={clockTime(event.occurred_at)}
              showCamera
              onOpen={open}
            />
          ) : (
            <EventCard key={event.id} event={event} onOpen={open} />
          );
        })}
      </Box>
    </section>
  );
}

/** Stays in view, below the page header where that does too. */
function DayHeading({ id, children }: { id: string; children: string }) {
  return (
    <Typography
      id={id}
      variant="h2"
      sx={{
        position: 'sticky',
        top: 'calc(56px + env(safe-area-inset-top))',
        zIndex: 1,
        mx: 'calc(-1 * var(--page-gutter))',
        px: 'var(--page-gutter)',
        pt: 1.5,
        pb: 1,
        bgcolor: 'background.default',
        [WITH_SIDE_NAV]: { top: 0 },
      }}
    >
      {children}
    </Typography>
  );
}
