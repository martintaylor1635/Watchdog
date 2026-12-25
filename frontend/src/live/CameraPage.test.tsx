import { act, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { CameraView } from '../api/types';
import { SessionProvider } from '../session/SessionProvider';
import { FakeWebSocket } from '../test/FakeWebSocket';
import { frameMessage, testHeader } from '../test/frameMessage';
import { stubLivePictures } from '../test/stubLivePictures';
import { UpdatesProvider } from '../updates/UpdatesProvider';
import { CameraPage } from './CameraPage';

const camera: CameraView = {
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
};

const answers = {
  '/api/session': {
    user: { id: '1', name: 'Ada' },
    role: 'viewer',
    login_url: '/auth/login',
    logout_url: '/auth/logout',
  },
  '/api/cameras': [camera],
  '/api/events?camera_id=gate&limit=10': { events: [], next_cursor: null },
};

it('says that nothing is detected only once there is a picture', async () => {
  stubLivePictures();
  vi.stubGlobal('fetch', (path: keyof typeof answers) =>
    Promise.resolve(Response.json(answers[path])),
  );
  const router = createMemoryRouter(
    [{ path: '/cameras/:id', element: <CameraPage /> }],
    { initialEntries: ['/cameras/gate'] },
  );
  render(
    <SessionProvider>
      <UpdatesProvider>
        <RouterProvider router={router} />
      </UpdatesProvider>
    </SessionProvider>,
  );
  expect(await screen.findByText('Waiting for picture…')).toBeVisible();
  expect(screen.getByText('No live picture.')).toBeVisible();

  const stream = FakeWebSocket.instances.find((socket) =>
    socket.url.endsWith('/ws/cameras/gate'),
  );
  act(() => {
    stream?.onmessage?.({ data: frameMessage(testHeader()) });
  });

  expect(await screen.findByText('Nothing detected right now.')).toBeVisible();
});
