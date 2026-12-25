import { onAccessRefused } from '../session/accessRefused';
import { FakeWebSocket } from '../test/FakeWebSocket';
import { keepSocketOpen } from './socket';

const LONGEST_DELAY_MS = 30_000;

function openSocket() {
  const onMessage = vi.fn();
  const onGone = vi.fn();
  const stop = keepSocketOpen({
    path: '/ws/updates',
    binary: false,
    pauseWhenHidden: false,
    onMessage,
    onGone,
  });
  return { stop, onMessage, onGone };
}

function closeFromServer(code: number) {
  FakeWebSocket.instances.at(-1)?.onclose?.({ code });
}

describe('keepSocketOpen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reconnects after the connection is lost', () => {
    const { stop, onMessage } = openSocket();
    closeFromServer(1006);
    vi.advanceTimersByTime(LONGEST_DELAY_MS);

    expect(FakeWebSocket.instances).toHaveLength(2);
    FakeWebSocket.instances[1]?.receiveJson('hello');
    expect(onMessage).toHaveBeenCalledWith('"hello"');
    stop();
  });

  it('waits longer after each failure, up to a limit', () => {
    vi.spyOn(Math, 'random').mockReturnValue(1);
    const { stop } = openSocket();
    for (const delay of [1000, 2000, 4000, 8000, 16_000, 30_000, 30_000]) {
      const sockets = FakeWebSocket.instances.length;
      closeFromServer(1006);
      vi.advanceTimersByTime(delay - 1);
      expect(FakeWebSocket.instances).toHaveLength(sockets);
      vi.advanceTimersByTime(1);
      expect(FakeWebSocket.instances).toHaveLength(sockets + 1);
    }
    stop();
  });

  it('waits longer too while the server accepts it only to refuse it', () => {
    vi.spyOn(Math, 'random').mockReturnValue(1);
    const { stop } = openSocket();
    for (const delay of [1000, 2000, 4000]) {
      const sockets = FakeWebSocket.instances.length;
      FakeWebSocket.instances.at(-1)?.onopen?.();
      closeFromServer(1013);
      vi.advanceTimersByTime(delay - 1);
      expect(FakeWebSocket.instances).toHaveLength(sockets);
      vi.advanceTimersByTime(1);
      expect(FakeWebSocket.instances).toHaveLength(sockets + 1);
    }
    stop();
  });

  it('retries soon again once a connection has worked', () => {
    vi.spyOn(Math, 'random').mockReturnValue(1);
    const { stop } = openSocket();
    closeFromServer(1006);
    vi.advanceTimersByTime(1000);
    FakeWebSocket.instances.at(-1)?.receiveJson('hello');
    closeFromServer(1006);
    vi.advanceTimersByTime(1000);

    expect(FakeWebSocket.instances).toHaveLength(3);
    stop();
  });

  it('does not reconnect once it is stopped', () => {
    const { stop } = openSocket();
    closeFromServer(1006);
    stop();
    vi.advanceTimersByTime(LONGEST_DELAY_MS);

    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('gives up on a camera that no longer exists', () => {
    const { onGone } = openSocket();
    closeFromServer(4404);
    vi.advanceTimersByTime(LONGEST_DELAY_MS);

    expect(onGone).toHaveBeenCalledOnce();
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it.each([
    ['tries again after a login ended, which another may replace', 4401, 2],
    ['gives up when access was taken away', 4403, 1],
  ])('%s', (_, code, sockets) => {
    const refused = vi.fn();
    const stopListening = onAccessRefused(refused);
    const { stop } = openSocket();
    closeFromServer(code);
    vi.advanceTimersByTime(LONGEST_DELAY_MS);

    expect(refused).toHaveBeenCalledOnce();
    expect(FakeWebSocket.instances).toHaveLength(sockets);
    stop();
    stopListening();
  });
});
