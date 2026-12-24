import Box from '@mui/material/Box';
import Skeleton from '@mui/material/Skeleton';
import { timelineItemsStyle } from './EventTimeline';

const PLACEHOLDERS = 8;

/** Takes the shape of the timeline while the first events load. */
export function TimelineSkeleton() {
  return (
    <Box role="status" aria-label="Loading events">
      <Skeleton width={72} height={24} sx={{ mt: 1.5, mb: 1 }} />
      <Box sx={timelineItemsStyle}>
        {Array.from({ length: PLACEHOLDERS }, (_, index) => (
          <Box
            key={index}
            sx={{
              display: { xs: 'flex', sm: 'block' },
              alignItems: 'center',
              gap: 1.5,
              px: { xs: 'var(--row-inset)', sm: 0 },
              py: { xs: 1.25, sm: 0 },
            }}
          >
            <Skeleton
              variant="rounded"
              sx={{
                width: { xs: 122, sm: '100%' },
                height: 'auto',
                aspectRatio: { xs: '3 / 2', sm: '16 / 9' },
              }}
            />
            <Box sx={{ flex: 1, pt: { sm: 1 } }}>
              <Skeleton width="45%" />
              <Skeleton width="70%" />
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}
