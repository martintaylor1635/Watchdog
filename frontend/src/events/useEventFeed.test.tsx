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

  it('drops older events that arrive after the filter changed', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket);
    const page = (id: string, label: string, cursor: string) =>
      Response.json({
        events: [event(id, 'gate', label, null)],
        next_cursor: cursor,
      });
    let answerOlder: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('cursor=')) {
          return new Promise<Response>((resolve) => {
            answerOlder = resolve;
          });
        }
        return Promise.resolve(
          url.includes('label=car')
            ? page('car', 'car', 'shared')
            : page('any', 'person', 'shared'),
        );
      }),
    );
    const { result, rerender } = renderHook(
      ({ label }) => useEventFeed({ cameraId: '', label, plate: '' }, 1),
      { wrapper: UpdatesProvider, initialProps: { label: '' } },
    );
    const ids = () => result.current.events.map((shown) => shown.id);
    await waitFor(() => {
      expect(ids()).toEqual(['any']);
    });

    let older = Promise.resolve();
    act(() => {
      older = result.current.loadMore();
    });
    rerender({ label: 'car' });
    await waitFor(() => {
      expect(ids()).toEqual(['car']);
    });
    await act(async () => {
      answerOlder(page('older', 'person', 'of the old filter'));
      await older;
    });

    expect(ids()).toEqual(['car']);
    expect(result.current.nextCursor).toBe('shared');
    expect(result.current.loadingMore).toBe(false);
  });
});
