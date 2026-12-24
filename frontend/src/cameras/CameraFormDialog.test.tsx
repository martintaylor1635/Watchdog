import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CameraView } from '../api/types';
import { FakeWebSocket } from '../test/FakeWebSocket';
import { UpdatesProvider } from '../updates/UpdatesProvider';
import { CameraFormDialog } from './CameraFormDialog';

const camera: CameraView = {
  id: 'gate',
  name: 'Gate',
  url: 'rtsp://admin:***@10.0.0.5:554/stream1',
  enabled: true,
  models: ['yolo26n.pt'],
  labels: [],
  confidence: 0.4,
  anpr: true,
  max_fps: 15,
  status: { camera_id: 'gate', state: 'online', message: null },
};

function serve(patchResponse: () => Response) {
  const fetchMock = vi.fn((path: string, init?: RequestInit) => {
    if (path === '/api/models') {
      return Promise.resolve(
        Response.json([
          { name: 'yolo26n.pt', labels: ['car', 'person'], builtin: true },
        ]),
      );
    }
    if (init?.method === 'PATCH') return Promise.resolve(patchResponse());
    return Promise.reject(new Error(`unexpected ${path}`));
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('WebSocket', FakeWebSocket);
  return () => {
    const patch = fetchMock.mock.calls.find(
      ([, init]) => init?.method === 'PATCH',
    );
    const body = patch?.[1]?.body;
    if (typeof body !== 'string') throw new Error('No PATCH was sent.');
    return JSON.parse(body) as Record<string, unknown>;
  };
}

function renderEditForm() {
  const onSaved = vi.fn();
  render(
    <UpdatesProvider>
      <CameraFormDialog camera={camera} onSaved={onSaved} onClose={vi.fn()} />
    </UpdatesProvider>,
  );
  return onSaved;
}

describe('CameraFormDialog when editing', () => {
  it('leaves the masked URL out of the update when it was not changed', async () => {
    const sentBody = serve(() =>
      Response.json({ ...camera, name: 'Front gate' }),
    );
    const onSaved = renderEditForm();

    const name = screen.getByLabelText(/^Name/);
    await userEvent.clear(name);
    await userEvent.type(name, 'Front gate');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(sentBody()).not.toHaveProperty('url');
    expect(sentBody()).toMatchObject({ name: 'Front gate', anpr: true });
  });

  it('sends the URL once the user changes it', async () => {
    const sentBody = serve(() => Response.json(camera));
    const onSaved = renderEditForm();

    const url = screen.getByLabelText(/^RTSP URL/);
    await userEvent.clear(url);
    await userEvent.type(url, 'rtsp://admin:secret@10.0.0.6/stream1');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(sentBody()).toHaveProperty(
      'url',
      'rtsp://admin:secret@10.0.0.6/stream1',
    );
  });

  it('shows server validation errors on the matching fields', async () => {
    serve(() =>
      Response.json(
        {
          error: {
            message: 'Invalid camera',
            fields: {
              url: 'must be an rtsp:// or rtsps:// URL with a host',
              max_fps: 'must be at most 60',
            },
          },
        },
        { status: 422 },
      ),
    );
    renderEditForm();

    await userEvent.type(screen.getByLabelText(/^RTSP URL/), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    const url = await screen.findByLabelText(/^RTSP URL/);
    await waitFor(() => {
      expect(url).toHaveAccessibleDescription(
        'must be an rtsp:// or rtsps:// URL with a host',
      );
    });
    expect(url).toBeInvalid();
    expect(
      screen.getByLabelText(/^Max frames per second/),
    ).toHaveAccessibleDescription('must be at most 60');
  });
});
