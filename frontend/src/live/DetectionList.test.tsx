import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { Detection } from '../api/types';
import { DetectionList } from './DetectionList';

function detection(
  label: string,
  trackId: number | null,
  confidence: number,
): Detection {
  return {
    label,
    confidence,
    box: { x1: 0, y1: 0, x2: 1, y2: 1 },
    model: 'yolo26n.pt',
    track_id: trackId,
    plate: null,
    plate_box: null,
  };
}

const rows = () =>
  screen.getAllByRole('listitem').map((row) => row.textContent);

it('keeps the order when confidences change', () => {
  const { rerender } = render(
    <DetectionList
      detections={[
        detection('dog', null, 0.99),
        detection('car', 2, 0.9),
        detection('person', 1, 0.5),
      ]}
    />,
  );
  expect(rows()).toEqual(['Person#150%', 'Car#290%', 'Dog99%']);
  rerender(
    <DetectionList
      detections={[detection('person', 1, 0.95), detection('car', 2, 0.6)]}
    />,
  );
  expect(rows()).toEqual(['Person#195%', 'Car#260%']);
});
