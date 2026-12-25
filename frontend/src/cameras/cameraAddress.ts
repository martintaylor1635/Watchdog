/** The ways to reach a camera; each has its own form of address. */
export type ConnectionKind = 'onvif' | 'rtsp' | 'capture';

export interface OnvifLogin {
  /** Host, and port or path where the device needs them. */
  address: string;
  username: string;
  password: string;
}

export interface CaptureSettings {
  /** Such as `/dev/video0`; empty when none is chosen. */
  device: string;
  /** `pal`, `ntsc`, or empty to keep what the card is set to. */
  standard: string;
  /** Number of the connector, or empty to keep the current one. */
  input: string;
}

export function connectionKind(url: string): ConnectionKind {
  if (url.startsWith('onvif:')) return 'onvif';
  if (url.startsWith('v4l2:')) return 'capture';
  return 'rtsp';
}

/** The schemes that people may type or paste, although none is needed. */
const usableScheme = /^(http|onvif):\/\//i;

/** What is wrong with the address of an ONVIF device, if anything. */
export function onvifAddressProblem(address: string): string | undefined {
  const typed = address.trim();
  if (usableScheme.test(typed)) return undefined;
  const scheme = /^\w+:\/\//.exec(typed)?.[0].toLowerCase();
  if (scheme?.startsWith('rtsp')) {
    return 'This is the address of a video stream. Choose RTSP above to use it.';
  }
  return (
    scheme &&
    `ONVIF does not work with ${scheme} here. Watchdog connects without encryption; leave out ${scheme} if you accept that.`
  );
}

/** What is wrong with the user name for an ONVIF device, if anything. */
export function onvifUserProblem(login: OnvifLogin): string | undefined {
  return login.password && !login.username
    ? 'Enter the user name that belongs to the password.'
    : undefined;
}

/** The address of an ONVIF device, or nothing until it can be used. */
export function onvifUrl(login: OnvifLogin, profile?: string): string {
  if (onvifAddressProblem(login.address) || onvifUserProblem(login)) return '';
  // People may paste the address of the device's web page.
  const address = login.address
    .trim()
    .replace(usableScheme, '')
    .replace(/\/$/, '');
  if (!address) return '';
  const user = login.username
    ? `${encodeURIComponent(login.username)}:${encodeURIComponent(login.password)}@`
    : '';
  const query = profile ? `?profile=${encodeURIComponent(profile)}` : '';
  return `onvif://${user}${address}${query}`;
}

export function captureUrl({
  device,
  standard,
  input,
}: CaptureSettings): string {
  if (!device) return '';
  const options = new URLSearchParams();
  if (input) options.set('input', input);
  if (standard) options.set('standard', standard);
  const query = options.toString();
  return `v4l2://${device}${query ? `?${query}` : ''}`;
}

export function captureSettings(url: string): CaptureSettings {
  const [address = '', query] = url.split('?');
  const options = new URLSearchParams(query);
  return {
    device: address.replace(/^v4l2:\/\//, ''),
    standard: options.get('standard') ?? '',
    input: options.get('input') ?? '',
  };
}

/** The part of an address that tells cameras apart. */
export function shortAddress(url: string): string {
  return url
    .replace(/^(rtsps?|onvif|v4l2):\/\/([^/]*@)?/i, '')
    .replace(/^([^?]*)\?profile=/, '$1 · ');
}
