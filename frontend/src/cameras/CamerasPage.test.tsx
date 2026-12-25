import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { SessionProvider } from '../session/SessionProvider';
import { FakeWebSocket } from '../test/FakeWebSocket';
import { UpdatesProvider } from '../updates/UpdatesProvider';
import { ADD_CAMERA_PARAM, CamerasPage } from './CamerasPage';

const session = {
  user: { id: '1', name: 'Ada' },
  role: 'admin',
  login_url: '/auth/login',
  logout_url: '/auth/logout',
};

function BackButton() {
  const navigate = useNavigate();
  return <button onClick={() => void navigate(-1)}>Back</button>;
}

describe('CamerasPage', () => {
  it('leads back to the page whose link opened the form', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal('fetch', (path: string) =>
      Promise.resolve(Response.json(path === '/api/session' ? session : [])),
    );
    render(
      <SessionProvider>
        <UpdatesProvider>
          <MemoryRouter
            initialEntries={['/', `/cameras?${ADD_CAMERA_PARAM}`]}
            initialIndex={1}
          >
            <BackButton />
            <Routes>
              <Route index element={<p>Live</p>} />
              <Route path="cameras" element={<CamerasPage />} />
            </Routes>
          </MemoryRouter>
        </UpdatesProvider>
      </SessionProvider>,
    );

    await userEvent.click(
      await screen.findByRole('button', { name: 'Cancel' }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByText('Live')).toBeVisible();
  });
});
