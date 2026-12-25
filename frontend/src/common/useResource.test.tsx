import { act, renderHook, waitFor } from '@testing-library/react';
import { FakeWebSocket } from '../test/FakeWebSocket';
import { UpdatesProvider } from '../updates/UpdatesProvider';
import { useResource } from './useResource';

describe('useResource', () => {
  it('loads again when the updates begin, as it may have changed', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket);
    const load = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('old')
      .mockResolvedValue('new');
    const { result } = renderHook(() => useResource(load), {
      wrapper: UpdatesProvider,
    });
    await waitFor(() => {
      expect(result.current.data).toBe('old');
    });

    act(() => {
      FakeWebSocket.instances.at(-1)?.open();
    });

    await waitFor(() => {
      expect(result.current.data).toBe('new');
    });
  });
});
