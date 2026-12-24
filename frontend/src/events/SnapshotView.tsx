import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useEffect, useRef, useState } from 'react';
import { snapshotUrl } from '../api/client';
import type { Event } from '../api/types';
import { SceneRenderer } from '../live/SceneRenderer';

type Load = 'loading' | 'shown' | 'missing';

/** The event's snapshot with the box of the detection that raised it. */
export function SnapshotView({ event }: { event: Event }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [load, setLoad] = useState<Load>('loading');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new SceneRenderer(canvas);
    let current = true;
    fetch(snapshotUrl(event.id))
      .then(async (response) => {
        if (!response.ok) throw new Error(response.statusText);
        const bitmap = await createImageBitmap(await response.blob());
        if (!current) {
          bitmap.close();
          return;
        }
        renderer.show(bitmap, [event.detection]);
        setLoad('shown');
      })
      .catch(() => {
        if (current) setLoad('missing');
      });
    return () => {
      current = false;
      renderer.dispose();
    };
  }, [event]);

  return (
    <Box
      sx={{
        position: 'relative',
        aspectRatio: '16 / 9',
        maxHeight: '70vh',
        width: '100%',
        bgcolor: 'common.black',
        borderRadius: 1,
        overflow: 'hidden',
      }}
    >
      <Box
        component="canvas"
        ref={canvasRef}
        role="img"
        aria-label={`Snapshot of ${event.detection.label} at ${event.camera_name}`}
        sx={{ display: 'block', width: '100%', height: '100%' }}
      />
      {load !== 'shown' && (
        <Typography
          color="text.secondary"
          sx={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
          }}
        >
          {load === 'loading'
            ? 'Loading snapshot…'
            : 'No snapshot is kept for this event.'}
        </Typography>
      )}
    </Box>
  );
}
