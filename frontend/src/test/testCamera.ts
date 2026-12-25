import type { CameraView } from '../api/types';

/** An online camera; only what a test cares about needs to be given. */
export function testCamera(changes: Partial<CameraView> = {}): CameraView {
  return {
    id: 'gate',
    name: 'Gate',
    url: null,
    enabled: true,
    models: ['yolo26n.pt'],
    labels: [],
    confidence: 0.4,
    anpr: false,
    max_fps: 15,
    analogue: false,
    status: { camera_id: 'gate', state: 'online', message: null },
    ...changes,
  };
}
