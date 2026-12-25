import { render, screen } from '@testing-library/react';
import { onAccessRefused } from '../session/accessRefused';
import { stubLivePictures } from '../test/stubLivePictures';
import { testEvent } from './eventFixture';
import { SnapshotView } from './SnapshotView';

function renderWithAnswer(answer: () => Promise<Response>) {
  stubLivePictures();
  vi.stubGlobal('fetch', vi.fn(answer));
  render(<SnapshotView event={testEvent('1')} />);
}

function refusal(status: number, message: string) {
  return () =>
    Promise.resolve(
      Response.json({ error: { message, fields: {} } }, { status }),
    );
}

describe('SnapshotView', () => {
  it('shows the picture', async () => {
    renderWithAnswer(() => Promise.resolve(new Response('jpeg')));

    expect(
      await screen.findByRole('img', { name: 'Snapshot of Car at gate' }),
    ).toBeVisible();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it.each([
    [
      'a missing picture',
      refusal(404, 'No snapshot for event 1.'),
      'No snapshot is kept for this event.',
    ],
    ['a server error', refusal(500, 'Server error'), 'Server error'],
    [
      'a lost connection',
      () => Promise.reject(new TypeError('Failed to fetch')),
      'Cannot reach the Watchdog server.',
    ],
  ])('says what went wrong after %s', async (_name, answer, message) => {
    renderWithAnswer(answer);

    expect(await screen.findByText(message)).toBeVisible();
  });

  it.each([401, 403])('has the session checked after a %i', async (status) => {
    const checkSession = vi.fn();
    const stop = onAccessRefused(checkSession);
    renderWithAnswer(refusal(status, 'Sign in first.'));

    expect(await screen.findByText('Sign in first.')).toBeVisible();
    expect(checkSession).toHaveBeenCalledOnce();
    stop();
  });
});
