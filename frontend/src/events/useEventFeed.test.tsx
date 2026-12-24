import { act, renderHook, waitFor } from '@testing-library/react';
import type { Event } from '../api/types';
import { FakeWebSocket } from '../test/FakeWebSocket';
import { UpdatesProvider } from '../updates/UpdatesProvider';
import { useEventFeed } from './useEventFeed';

function event(
  id: string,
  cameraId: string,
  label: string,
  plate: string | null,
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

describe('useEventFeed', () => {
  it('adds live events only when they match the filters', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket);
    const fetchMock = vi.fn(() =>
      Promise.resolve(Response.json({ events: [], next_cursor: null })),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(
      () =>
        useEventFeed({ cameraId: 'gate', label: 'car', plate: 'ab 12' }, 50),
      { wrapper: UpdatesProvider },
    );
    await waitFor(() => {
      expect(result.current.loaded).toBe(true);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/events?camera_id=gate&label=car&plate=AB12&limit=50',
      { method: 'GET' },
    );

    const updates = FakeWebSocket.instances.find((socket) =>
      socket.url.endsWith('/ws/updates'),
    );
    act(() => {
      for (const live of [
        event('match', 'gate', 'car', 'XAB12CD'),
        event('other camera', 'yard', 'car', 'AB12CD'),
        event('other label', 'gate', 'person', 'AB12CD'),
        event('no plate', 'gate', 'car', null),
        event('other plate', 'gate', 'car', 'ZZ99'),
      ]) {
        updates?.receiveJson({ type: 'event', event: live });
      }
    });

    expect(result.current.events.map((shown) => shown.id)).toEqual(['match']);
  });
});
