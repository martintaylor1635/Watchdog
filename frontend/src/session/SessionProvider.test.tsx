import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../api/client';
import { FakeWebSocket } from '../test/FakeWebSocket';
import { UpdatesProvider } from '../updates/UpdatesProvider';
import { SessionProvider } from './SessionProvider';
import { SignedInUser } from './SignedInUser';

const loginUrl = 'https://watchdog.example/auth/login';
const signedIn = {
  user: { id: '1', name: 'Ada' },
  role: 'viewer',
  login_url: loginUrl,
  logout_url: '/auth/logout',
};
const signedOut = { ...signedIn, user: null, role: null };
const withoutAccess = { ...signedIn, role: null };
const withoutLogin = {
  user: null,
  role: 'admin',
  login_url: null,
  logout_url: null,
};

/** Answers `/api/session` with `state.session` and refuses the rest. */
function stubServer(session: object) {
  const state = { session };
  const fetchMock = vi.fn((path: string) =>
    Promise.resolve(
      path === '/api/session'
        ? Response.json(state.session)
        : Response.json(
            { error: { message: 'Sign in first.', fields: {} } },
            { status: 401 },
          ),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('WebSocket', FakeWebSocket);
  return state;
}

function renderApp() {
  render(
    <SessionProvider>
      <UpdatesProvider>
        <p>Cameras</p>
        <SignedInUser />
      </UpdatesProvider>
    </SessionProvider>,
  );
}

describe('SessionProvider', () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    history.replaceState(null, '', '/events?label=car');
  });

  it('shows the app without a user when there is no login', async () => {
    stubServer(withoutLogin);
    renderApp();
    expect(await screen.findByText('Cameras')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
  });

  it('offers a login that leads back to the same page', async () => {
    stubServer(signedOut);
    renderApp();
    expect(
      await screen.findByRole('link', { name: 'Sign in' }),
    ).toHaveAttribute('href', `${loginUrl}?next=%2Fevents%3Flabel%3Dcar`);
    expect(screen.queryByText('Cameras')).toBeNull();
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it('says when a login failed', async () => {
    history.replaceState(null, '', '/?sign_in=failed');
    stubServer(signedOut);
    renderApp();
    expect(await screen.findByRole('alert')).toHaveTextContent('did not work');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      `${loginUrl}?next=%2F`,
    );
  });

  it('tells people without access which ID to pass on', async () => {
    const server = stubServer(withoutAccess);
    renderApp();
    expect(await screen.findByText('1')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeVisible();
    expect(screen.queryByText('Cameras')).toBeNull();
    expect(FakeWebSocket.instances).toHaveLength(0);

    server.session = signedIn;
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText('Cameras')).toBeVisible();
  });

  it('notices that access was taken away', async () => {
    const server = stubServer(signedIn);
    renderApp();
    expect(await screen.findByText('Cameras')).toBeVisible();

    server.session = withoutAccess;
    act(() => {
      FakeWebSocket.instances[0]?.onclose?.({ code: 4403 });
    });

    expect(await screen.findByText('You have no access yet')).toBeVisible();
    expect(screen.queryByText('Cameras')).toBeNull();
  });

  it.each([
    ['a request', () => api.listCameras().catch(() => undefined)],
    [
      'the updates socket',
      () => {
        FakeWebSocket.instances[0]?.onclose?.({ code: 4401 });
        return Promise.resolve();
      },
    ],
  ])('asks to sign in again when %s is refused', async (_name, refuse) => {
    const server = stubServer(signedIn);
    renderApp();
    expect(await screen.findByText('Ada')).toBeVisible();

    server.session = signedOut;
    await act(async () => {
      await refuse();
    });

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Sign in' })).toBeVisible();
    });
    expect(screen.queryByText('Cameras')).toBeNull();
  });
});
