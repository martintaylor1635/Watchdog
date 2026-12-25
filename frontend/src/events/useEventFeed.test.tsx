import {
  act,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { FakeWebSocket } from '../test/FakeWebSocket';
import { stubLivePictures } from '../test/stubLivePictures';
import { UpdatesProvider } from '../updates/UpdatesProvider';
import { testEvent } from './eventFixture';
import { noFilter } from './eventFilter';
import { SnapshotView } from './SnapshotView';
import { useEventFeed } from './useEventFeed';
import { useHeldBackEvents } from './useHeldBackEvents';

describe('useEventFeed', () => {
  it('adds live events only when they match the filters', async () => {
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
        testEvent('match', {
          cameraId: 'gate',
          label: 'car',
          plate: 'XAB12CD',
        }),
        testEvent('other camera', {
          cameraId: 'yard',
          label: 'car',
          plate: 'AB12CD',
        }),
        testEvent('other label', {
          cameraId: 'gate',
          label: 'person',
          plate: 'AB12CD',
        }),
        testEvent('no plate', { cameraId: 'gate', label: 'car' }),
        testEvent('other plate', {
          cameraId: 'gate',
          label: 'car',
          plate: 'ZZ99',
        }),
      ]) {
        updates?.receiveJson({ type: 'event', event: live });
      }
    });

    expect(result.current.events.map((shown) => shown.id)).toEqual(['match']);
  });

  it('keeps live events that overtake the answer with the first page', async () => {
    let answer: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      ),
    );
    const { result } = renderHook(() => useEventFeed(noFilter, 50), {
      wrapper: UpdatesProvider,
    });

    const updates = FakeWebSocket.instances.at(-1);
    act(() => {
      updates?.open();
    });
    act(() => {
      updates?.receiveJson({ type: 'event', event: testEvent('3') });
    });
    // The server read the page before the third event.
    answer(
      Response.json({
        events: [testEvent('2'), testEvent('1')],
        next_cursor: null,
      }),
    );
    await waitFor(() => {
      expect(result.current.loaded).toBe(true);
    });

    expect(result.current.events.map((shown) => shown.id)).toEqual([
      '3',
      '2',
      '1',
    ]);
  });

  it('misses no event around the first opening of the socket', async () => {
    const answers: ((ids: string[]) => void)[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            answers.push((ids) => {
              const events = ids.map((id) => testEvent(id));
              resolve(Response.json({ events, next_cursor: null }));
            });
          }),
      ),
    );
    const { result } = renderHook(() => useEventFeed(noFilter, 50), {
      wrapper: UpdatesProvider,
    });
    const ids = () => result.current.events.map((shown) => shown.id);
    answers[0]?.(['1']);
    await waitFor(() => {
      expect(ids()).toEqual(['1']);
    });

    const updates = FakeWebSocket.instances.at(-1);
    act(() => {
      updates?.open();
    });
    act(() => {
      updates?.receiveJson({ type: 'event', event: testEvent('3') });
    });
    // The server read the list before the last event.
    answers[1]?.(['2', '1']);

    await waitFor(() => {
      expect(ids()).toEqual(['3', '2', '1']);
    });

    // The last event does not hide that others are missing before it.
    act(() => {
      result.current.reload();
    });
    act(() => {
      updates?.receiveJson({ type: 'event', event: testEvent('9') });
    });
    answers[2]?.(['8', '7']);
    await waitFor(() => {
      expect(ids()).toEqual(['9', '8', '7']);
    });

    // Not even if the server has read that event as well.
    act(() => {
      result.current.reload();
    });
    act(() => {
      updates?.receiveJson({ type: 'event', event: testEvent('20') });
    });
    answers[3]?.(['20', '19']);
    await waitFor(() => {
      expect(ids()).toEqual(['20', '19']);
    });
  });

  it('drops older events that arrive after the filter changed', async () => {
    const page = (id: string, label: string, cursor: string) =>
      Response.json({
        events: [testEvent(id, { cameraId: 'gate', label })],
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
      ({ label }) => useEventFeed({ ...noFilter, label }, 1),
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
    expect(result.current.older).toEqual({ cursor: 'shared' });
    expect(result.current.loadingMore).toBe(false);
  });

  it('keeps loaded older events when a reload continues the list', async () => {
    let firstPage = ['3', '2'];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const ids = url.includes('cursor=') ? ['1', '0'] : firstPage;
        return Promise.resolve(
          Response.json({
            events: ids.map((id) => testEvent(id)),
            next_cursor: `after ${ids.at(-1) ?? ''}`,
          }),
        );
      }),
    );
    const { result } = renderHook(() => useEventFeed(noFilter, 2), {
      wrapper: UpdatesProvider,
    });
    const ids = () => result.current.events.map((shown) => shown.id);
    await waitFor(() => {
      expect(ids()).toEqual(['3', '2']);
    });
    await act(() => result.current.loadMore());

    firstPage = ['4', '3'];
    act(() => {
      result.current.reload();
    });
    await waitFor(() => {
      expect(ids()).toEqual(['4', '3', '2', '1', '0']);
    });
    expect(result.current.older).toEqual({ cursor: 'after 0' });

    // Too much was missed to know what lies between, so the list starts anew.
    firstPage = ['9', '8'];
    act(() => {
      result.current.reload();
    });
    await waitFor(() => {
      expect(ids()).toEqual(['9', '8']);
    });
    expect(result.current.older).toEqual({ cursor: 'after 8' });
  });

  it('does not load the open picture again when the list is reloaded', async () => {
    stubLivePictures();
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        url.endsWith('/snapshot')
          ? new Response('jpeg')
          : Response.json({ events: [testEvent('1')], next_cursor: null }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const requests = (part: string) =>
      fetchMock.mock.calls.filter(([url]) => url.includes(part)).length;
    function OpenEvent() {
      const { events } = useEventFeed(noFilter, 50);
      return events[0] ? <SnapshotView event={events[0]} /> : null;
    }
    render(<OpenEvent />, { wrapper: UpdatesProvider });
    await screen.findByRole('img');

    await act(async () => {
      FakeWebSocket.instances.at(-1)?.open();
      await new Promise((resolve) => setTimeout(resolve));
    });

    expect(requests('/api/events?')).toBe(2);
    expect(requests('/snapshot')).toBe(1);
  });

  it('drops the oldest of too many live events and can load them', async () => {
    const at = (number: number) =>
      new Date(Date.UTC(2026, 11, 24) + number * 1000).toISOString();
    const numbered = (number: number) => ({
      ...testEvent(String(number)),
      occurred_at: at(number),
    });
    let newest = 1;
    // Answers like the server, with the number of an event as the cursor.
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const query = new URL(url, 'http://localhost').searchParams;
        const until = query.get('until');
        const cursor = query.get('cursor');
        let next = cursor ? Number(cursor) - 1 : newest;
        while (until && at(next) > until) next -= 1;
        const ids = [next, next - 1].filter((number) => number >= 0);
        const last = ids.at(-1) ?? 0;
        return Promise.resolve(
          Response.json({
            events: ids.map(numbered),
            next_cursor: last > 0 ? String(last) : null,
          }),
        );
      }),
    );
    const { result } = renderHook(() => useEventFeed(noFilter, 2), {
      wrapper: UpdatesProvider,
    });
    const updates = FakeWebSocket.instances.at(-1);
    await act(async () => {
      updates?.open();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.loaded).toBe(true);
    });
    const receive = (count: number) => {
      act(() => {
        for (let sent = 0; sent < count; sent += 1) {
          newest += 1;
          updates?.receiveJson({ type: 'event', event: numbered(newest) });
        }
      });
    };
    const ids = () => result.current.events.map((shown) => Number(shown.id));
    const countdown = (from: number, to: number) =>
      Array.from({ length: from - to + 1 }, (_, index) => from - index);
    expect(result.current.older).toBeNull();

    receive(502);
    expect(ids()).toEqual(countdown(503, 4));

    for (const oldest of [3, 1, 0]) {
      await act(() => result.current.loadMore());
      expect(ids()).toEqual(countdown(503, oldest));
    }
    expect(result.current.older).toBeNull();

    // More than the maximum stays when someone asked for it.
    receive(1);
    expect(ids()).toEqual(countdown(504, 1));
    let older = Promise.resolve();
    act(() => {
      older = result.current.loadMore();
    });
    receive(1);
    await act(() => older);
    expect(ids()).toEqual(countdown(505, 0));
  });

  it('keeps what someone reads further down, and the order of time', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json({ events: [testEvent('0')], next_cursor: null }),
        ),
      ),
    );
    const { result } = renderHook(
      () => {
        const feed = useEventFeed(noFilter, 2);
        return { feed, ...useHeldBackEvents(feed.events) };
      },
      { wrapper: UpdatesProvider },
    );
    await waitFor(() => {
      expect(result.current.feed.loaded).toBe(true);
    });
    const updates = FakeWebSocket.instances.at(-1);
    const start = Date.parse(testEvent('0').occurred_at);
    const receive = (seconds: number) => {
      const live = {
        ...testEvent(String(seconds)),
        occurred_at: new Date(start + seconds * 1000).toISOString(),
      };
      updates?.receiveJson({ type: 'event', event: live });
    };
    const scrollTo = (position: number) => {
      vi.stubGlobal('scrollY', position);
      act(() => {
        window.dispatchEvent(new window.Event('scroll'));
      });
    };

    scrollTo(900);
    act(() => {
      for (let second = 1; second <= 600; second += 1) receive(second);
    });
    expect(result.current.shown.map(({ id }) => id)).toEqual(['0']);
    expect(result.current.heldBack).toBe(600);

    scrollTo(0);
    expect(result.current.shown).toHaveLength(500);
    act(() => {
      receive(602);
      receive(601);
    });
    expect(result.current.shown.slice(0, 3).map(({ id }) => id)).toEqual([
      '602',
      '601',
      '600',
    ]);
  });
});
