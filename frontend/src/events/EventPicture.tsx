import ImageNotSupportedOutlinedIcon from '@mui/icons-material/ImageNotSupportedOutlined';
import Box from '@mui/material/Box';
import { useState } from 'react';
import { snapshotUrl } from '../api/client';
import type { Event } from '../api/types';
import { cropPosition } from './cropPosition';

interface EventPictureProps {
  event: Event;
  /** Width / height of the frame that the picture is cropped to. */
  ratio: number;
}

/** The event's snapshot as a thumbnail, cropped around what was seen. */
export function EventPicture({ event, ratio }: EventPictureProps) {
  const [missing, setMissing] = useState(false);
  const [position, setPosition] = useState('50% 50%');
  const frame = { width: '100%', aspectRatio: ratio, bgcolor: 'action.hover' };
  if (missing) {
    return (
      <Box
        sx={{
          ...frame,
          display: 'grid',
          placeContent: 'center',
          justifyItems: 'center',
          gap: 0.5,
          color: 'text.secondary',
          typography: 'caption',
        }}
      >
        <ImageNotSupportedOutlinedIcon fontSize="small" />
        No snapshot
      </Box>
    );
  }
  return (
    <Box
      component="img"
      src={snapshotUrl(event.id)}
      alt=""
      loading="lazy"
      onLoad={({ currentTarget }) => {
        const { naturalWidth, naturalHeight } = currentTarget;
        setPosition(
          cropPosition(
            event.detection.box,
            naturalWidth / naturalHeight,
            ratio,
          ),
        );
      }}
      onError={() => {
        setMissing(true);
      }}
      sx={{
        ...frame,
        display: 'block',
        objectFit: 'cover',
        objectPosition: position,
      }}
    />
  );
}
