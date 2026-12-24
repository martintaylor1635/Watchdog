import type { Event } from '../api/types';

/** An event for tests; only what a test cares about needs to be given. */
export function testEvent(
  id: string,
  {
    cameraId = 'gate',
    label = 'car',
    plate = null,
  }: { cameraId?: string; label?: string; plate?: string | null } = {},
): Event {
  return {
    id,
    occurred_at: '2026-12-24T17:00:00Z',
    rule_id: 'rule',
    rule_name: 'Rule',
    camera_id: cameraId,
    camera_name: cameraId,
    detection: {
      label,
      confidence: 0.8,
      box: { x1: 0, y1: 0, x2: 1, y2: 1 },
      model: 'yolo26n.pt',
      track_id: null,
      plate,
      plate_box: null,
    },
  };
}
