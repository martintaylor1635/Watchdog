import Box from '@mui/material/Box';
import { useEffect, useRef, useState } from 'react';
import { ApiError, loadSnapshot } from '../api/client';
import type { Event } from '../api/types';
import { labelText } from '../common/detectionDisplay';
import { SceneRenderer } from '../live/SceneRenderer';

interface Loaded {
  eventId: string;
  /** Why there is no picture; null when it is shown. */
  problem: string | null;
}

function problemText(error: unknown): string {
  if (!(error instanceof ApiError)) return 'The snapshot cannot be shown.';
  return error.status === 404
    ? 'No snapshot is kept for this event.'
    : error.message;
}

/**
 * The event's snapshot with the box of the detection that raised it. It takes
 * the shape of the picture, as large as the width and the CSS variable
 * `--snapshot-max-height` allow.
 */
export function SnapshotView({ event }: { event: Event }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  /** Kept while the next one loads, which is often from a similar camera. */
  const [ratio, setRatio] = useState(16 / 9);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new SceneRenderer(canvas);
    let current = true;
    loadSnapshot(event.id)
      .then(async (jpeg) => {
        const bitmap = await createImageBitmap(jpeg);
        if (!current) {
          bitmap.close();
          return;
        }
        setRatio(bitmap.width / bitmap.height);
        renderer.show(bitmap, [event.detection]);
        setLoaded({ eventId: event.id, problem: null });
      })
      .catch((failure: unknown) => {
        if (!current) return;
        setLoaded({ eventId: event.id, problem: problemText(failure) });
      });
    return () => {
      current = false;
      renderer.dispose();
    };
  }, [event]);

  // Never show the previous event's picture next to this one's details.
  const settled = loaded?.eventId === event.id;
  const shown = settled && loaded.problem === null;
  return (
    <Box
      sx={{
        position: 'relative',
        width: `min(100%, var(--snapshot-max-height) * ${ratio})`,
        aspectRatio: ratio,
        bgcolor: 'action.hover',
      }}
    >
      <Box
        component="canvas"
        ref={canvasRef}
        role="img"
        aria-label={`Snapshot of ${labelText(event.detection.label)} at ${event.camera_name}`}
        sx={{
          position: 'absolute',
          width: '100%',
          height: '100%',
          visibility: shown ? 'visible' : 'hidden',
        }}
      />
      {!shown && (
        <Box
          role="status"
          sx={{
            position: 'absolute',
            inset: 0,
            p: 2,
            display: 'grid',
            placeItems: 'center',
            textAlign: 'center',
            color: 'text.secondary',
          }}
        >
          {settled ? loaded.problem : 'Loading snapshot…'}
        </Box>
      )}
    </Box>
  );
}
