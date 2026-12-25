import { act, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { SessionProvider } from '../session/SessionProvider';
import { FakeWebSocket } from '../test/FakeWebSocket';
import { frameMessage, testHeader } from '../test/frameMessage';
import { stubLivePictures } from '../test/stubLivePictures';
import { testCamera } from '../test/testCamera';
import { testSession } from '../test/testSession';
import { UpdatesProvider } from '../updates/UpdatesProvider';
import { CameraPage } from './CameraPage';

const answers = {
  '/api/session': testSession('viewer'),
  '/api/cameras': [testCamera()],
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
