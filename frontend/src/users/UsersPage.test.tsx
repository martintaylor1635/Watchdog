import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { Role, User } from '../api/types';
import { AppShell } from '../AppShell';
import { AdminOnly } from '../session/AdminOnly';
import { SessionProvider } from '../session/SessionProvider';
import { FakeWebSocket } from '../test/FakeWebSocket';
import { UpdatesProvider } from '../updates/UpdatesProvider';
import { UsersPage } from './UsersPage';

const invited: User = {
  id: 'u1',
  email: 'ada@example.com',
  user_id: null,
  name: null,
  role: 'viewer',
};

function renderUsersPage(role: Role, users: User[] = [invited]) {
  const fetchMock = vi.fn<
    (path: string, init?: RequestInit) => Promise<Response>
  >((path) =>
    Promise.resolve(
      Response.json(
        path === '/api/session'
          ? {
              user: { id: 'me', name: 'Me' },
              role,
              login_url: '/auth/login',
              logout_url: '/auth/logout',
            }
          : { users, configured_admins: ['boss@example.com'] },
      ),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('WebSocket', FakeWebSocket);
  render(
    <SessionProvider>
      <UpdatesProvider>
        <MemoryRouter initialEntries={['/users']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route element={<AdminOnly />}>
                <Route path="users" element={<UsersPage />} />
              </Route>
            </Route>
          </Routes>
        </MemoryRouter>
      </UpdatesProvider>
    </SessionProvider>,
  );
  return fetchMock;
}

function navigationLinks() {
  return within(screen.getByRole('navigation', { name: 'Main' }))
    .getAllByRole('link')
    .map((link) => link.textContent);
}

describe('UsersPage', () => {
  it('lists users and lets administrators add one by ID', async () => {
    const user = userEvent.setup();
    const fetchMock = renderUsersPage('admin');
    expect(await screen.findByText('ada@example.com')).toBeVisible();
    expect(screen.getByText(/boss@example.com/)).toBeVisible();
    expect(navigationLinks()).toContain('Users');

    await user.click(screen.getByRole('button', { name: 'Add user' }));
    await user.click(screen.getByRole('combobox', { name: 'Add by' }));
    await user.click(screen.getByRole('option', { name: 'User ID' }));
    await user.type(screen.getByRole('textbox', { name: /User ID/ }), 'bob');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const added = fetchMock.mock.calls.find(
      ([, init]) => init?.method === 'POST',
    );
    expect(added?.[0]).toBe('/api/users');
    expect(added?.[1]?.body).toBe(
      JSON.stringify({ user_id: 'bob', role: 'viewer' }),
    );
  });

  it('names people by their address, as they can choose their name', async () => {
    const user = userEvent.setup();
    const ada = { ...invited, user_id: 'a1', name: 'Ada' };
    renderUsersPage('admin', [
      ada,
      { ...ada, id: 'u2', email: 'eve@example.com', user_id: 'e1' },
      { ...ada, id: 'u3', email: null, user_id: 'x1' },
    ]);
    await user.click(
      await screen.findByRole('button', { name: 'Edit eve@example.com (Ada)' }),
    );
    expect(
      screen.getByRole('dialog', { name: 'Edit eve@example.com (Ada)' }),
    ).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Delete x1 (Ada)' }));
    expect(
      screen.getByRole('dialog', { name: 'Delete user “x1 (Ada)”?' }),
    ).toBeVisible();
  });

  it('shows viewers only what they can use', async () => {
    const fetchMock = renderUsersPage('viewer');
    expect(await screen.findByText('For administrators')).toBeVisible();
    expect(navigationLinks()).toEqual(['Live', 'Events']);
    expect(fetchMock).not.toHaveBeenCalledWith('/api/users', expect.anything());
  });

  it('shows whose access it is when an address may have a new owner', async () => {
    const user = userEvent.setup();
    renderUsersPage('admin', [{ ...invited, user_id: 'id-7', name: 'Ada' }]);
    expect(await screen.findByText('Tied to user ID id-7')).toBeVisible();

    await user.click(screen.getByRole('button', { name: /^Edit/ }));
    expect(
      within(screen.getByRole('dialog')).getByText(/Tied to user ID id-7/),
    ).toBeVisible();
  });
});
