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
  analogue: false,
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

describe('CameraFormDialog when adding', () => {
  function serveNewCamera(answers: Record<string, () => Response>) {
    const posts: Record<string, unknown> = {};
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal('fetch', (path: string, init?: RequestInit) => {
      if (typeof init?.body === 'string') posts[path] = JSON.parse(init.body);
      const answer = answers[path];
      return Promise.resolve(answer ? answer() : Response.json([]));
    });
    const onSaved = vi.fn();
    render(
      <UpdatesProvider>
        <CameraFormDialog onSaved={onSaved} onClose={vi.fn()} />
      </UpdatesProvider>,
    );
    return { posts, onSaved };
  }
  const stream = {
    profile: 'ch1',
    name: 'Main',
    source: 'a',
    encoding: 'H264',
    width: 704,
    height: 576,
  };

  it('finds an ONVIF device and saves the chosen stream', async () => {
    const { posts, onSaved } = serveNewCamera({
      '/api/onvif/devices': () =>
        Response.json([{ name: 'Recorder', url: 'onvif://10.0.0.5:8000' }]),
      '/api/onvif/streams': () =>
        Response.json({
          manufacturer: 'Acme',
          model: 'R1',
          streams: [stream, { ...stream, profile: 'ch2', source: 'b' }],
        }),
      '/api/cameras': () => Response.json(camera, { status: 201 }),
    });

    await userEvent.type(screen.getByLabelText(/^Name/), 'Yard');
    await userEvent.click(
      screen.getByRole('button', { name: 'Search the network' }),
    );
    const found = await screen.findByRole('button', { name: /Recorder/ });
    expect(screen.getByText(/can learn the password/)).toBeVisible();
    await userEvent.click(found);
    await userEvent.type(screen.getByLabelText(/^User name/), 'admin');
    await userEvent.type(screen.getByLabelText(/^Password/), 'a@b');
    await userEvent.click(
      screen.getByRole('button', { name: 'Connect and list streams' }),
    );
    await userEvent.click(
      await screen.findByRole('combobox', { name: 'Stream' }),
    );
    await userEvent.click(screen.getByRole('option', { name: /^Camera 2/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    const login = 'onvif://admin:a%40b@10.0.0.5:8000';
    expect(posts['/api/onvif/streams']).toEqual({ url: login });
    expect(posts['/api/cameras']).toMatchObject({
      name: 'Yard',
      url: `${login}?profile=ch2`,
      analogue: false,
    });
  });

  it('does not connect to an https:// address without encryption', async () => {
    serveNewCamera({});

    const address = screen.getByLabelText(/^Address/);
    await userEvent.type(address, 'https://10.0.0.5');

    expect(address).toBeInvalid();
    expect(address).toHaveAccessibleDescription(/without encryption/);
    expect(
      screen.getByRole('button', { name: 'Connect and list streams' }),
    ).toBeDisabled();
  });

  it('says why a device gives no streams', async () => {
    serveNewCamera({
      '/api/onvif/streams': () =>
        Response.json(
          {
            error: {
              message: 'Some fields are not valid.',
              fields: { url: 'The device refused the password.' },
            },
          },
          { status: 422 },
        ),
    });

    await userEvent.type(screen.getByLabelText(/^Address/), '10.0.0.5');
    await userEvent.click(
      screen.getByRole('button', { name: 'Connect and list streams' }),
    );

    expect(
      await screen.findByText('The device refused the password.'),
    ).toBeVisible();
  });

  it('adds a capture card as an analogue picture', async () => {
    const { posts, onSaved } = serveNewCamera({
      '/api/capture-devices': () =>
        Response.json([{ name: 'USB Video', url: 'v4l2:///dev/video0' }]),
      '/api/cameras': () => Response.json(camera, { status: 201 }),
    });

    await userEvent.click(screen.getByRole('button', { name: 'Capture card' }));
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Capture card' }),
    );
    await userEvent.click(
      await screen.findByRole('option', { name: /USB Video/ }),
    );
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Television standard' }),
    );
    await userEvent.click(screen.getByRole('option', { name: /^PAL/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(posts['/api/cameras']).toMatchObject({
      url: 'v4l2:///dev/video0?standard=pal',
      analogue: true,
    });
  });
});
