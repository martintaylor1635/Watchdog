import {
  captureSettings,
  captureUrl,
  onvifAddressProblem,
  onvifUrl,
  onvifUserProblem,
  shortAddress,
} from './cameraAddress';

describe('onvifUrl', () => {
  it('escapes the login and the profile', () => {
    const login = { address: '10.0.0.5', username: 'a@b', password: 'c/d:?' };
    expect(onvifUrl(login, 'main&1')).toBe(
      'onvif://a%40b:c%2Fd%3A%3F@10.0.0.5?profile=main%261',
    );
  });

  it('accepts the address of a web page and needs no login', () => {
    const login = { address: ' http://cam:8000/ ', username: '', password: '' };
    expect(onvifUrl(login)).toBe('onvif://cam:8000');
  });

  it.each(['https://cam:8000', ' HTTPS://cam '])(
    'does not turn %s into an unencrypted ONVIF address',
    (address) => {
      expect(onvifUrl({ address, username: 'admin', password: 'x' })).toBe('');
      expect(onvifAddressProblem(address)).toMatch(/without encryption/);
    },
  );

  it.each(['rtsp://cam/stream', 'RTSPS://cam'])(
    'sends "%s" to the form for streams',
    (address) => {
      expect(onvifUrl({ address, username: 'admin', password: 'x' })).toBe('');
      expect(onvifAddressProblem(address)).toMatch(/Choose RTSP/);
    },
  );

  it.each(['', 'cam:8000', 'http://cam', 'onvif://cam'])(
    'finds nothing wrong with "%s"',
    (address) => {
      expect(onvifAddressProblem(address)).toBeUndefined();
    },
  );

  it('is empty while a password has no user name', () => {
    const login = { address: 'cam', username: '', password: 'x' };
    expect(onvifUrl(login)).toBe('');
    expect(onvifUserProblem(login)).toMatch(/Enter the user name/);
    expect(onvifUserProblem({ ...login, username: 'a' })).toBeUndefined();
  });

  it('is empty without an address', () => {
    const login = { address: ' ', username: 'admin', password: 'x' };
    expect(onvifUrl(login)).toBe('');
  });
});

describe('capture card addresses', () => {
  it.each([
    'v4l2:///dev/video0',
    'v4l2:///dev/video2?input=1&standard=pal',
    'v4l2:///dev/video0?standard=ntsc',
  ])('survive being taken apart: %s', (url) => {
    expect(captureUrl(captureSettings(url))).toBe(url);
  });
});

describe('shortAddress', () => {
  it.each([
    ['rtsp://admin:***@10.0.0.5:554/a?b=1', '10.0.0.5:554/a?b=1'],
    ['onvif://admin:***@10.0.0.5?profile=ch2', '10.0.0.5 · ch2'],
    ['v4l2:///dev/video0?standard=pal', '/dev/video0?standard=pal'],
  ])('shortens %s', (url, short) => {
    expect(shortAddress(url)).toBe(short);
  });
});
