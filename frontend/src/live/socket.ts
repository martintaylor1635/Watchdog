import { reportAccessRefused } from '../session/accessRefused';

/** Close code the server uses for people who are not signed in. */
const SIGN_IN_REQUIRED = 4401;
/** Close code the server uses for people whom nobody gave access. */
const NO_ACCESS = 4403;
/** Close code the server uses when the camera does not exist (any more). */
const CAMERA_GONE = 4404;

const FIRST_DELAY_MS = 1_000;
const MAX_DELAY_MS = 30_000;

/** Exponential backoff with jitter, so many clients do not retry in step. */
function reconnectDelay(attempt: number): number {
  const ceiling = Math.min(MAX_DELAY_MS, FIRST_DELAY_MS * 2 ** attempt);
  return ceiling / 2 + (Math.random() * ceiling) / 2;
}

interface SocketOptions {
  path: string;
  binary: boolean;
  /** Close while the page is hidden and reopen when it is shown again. */
  pauseWhenHidden: boolean;
  onMessage: (data: unknown) => void;
  onOpen?: () => void;
  onClose?: () => void;
  /** Closed because the page is hidden; reopens when it is shown again. */
  onPause?: () => void;
  onGone?: () => void;
}

/**
 * Keeps a same-origin WebSocket open, reconnecting after failures, until the
 * returned function is called or the server closes it for good.
 */
export function keepSocketOpen(options: SocketOptions): () => void {
  let socket: WebSocket | null = null;
  let retryTimer: number | undefined;
  let attempt = 0;
  let stopped = false;

  const connect = () => {
    retryTimer = undefined;
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${location.host}${options.path}`);
    if (options.binary) ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      options.onOpen?.();
    };
    ws.onmessage = (message) => {
      if (socket !== ws) return;
      // Not when it opens: the server also accepts those that it then refuses.
      attempt = 0;
      options.onMessage(message.data);
    };
    ws.onclose = (close) => {
      if (socket !== ws) return;
      socket = null;
      options.onClose?.();
      if (close.code === CAMERA_GONE) {
        stopped = true;
        options.onGone?.();
      } else if (close.code === NO_ACCESS) {
        stopped = true;
        reportAccessRefused();
      } else if (close.code === SIGN_IN_REQUIRED) {
        reportAccessRefused();
      }
      // Also after an ended login: if the user signed in again in another tab,
      // the page stays and needs its socket. Otherwise the page stops it.
      if (!stopped) {
        retryTimer = window.setTimeout(connect, reconnectDelay(attempt++));
      }
    };
    socket = ws;
  };

  const disconnect = () => {
    window.clearTimeout(retryTimer);
    retryTimer = undefined;
    const ws = socket;
    socket = null;
    ws?.close();
  };

  const onVisibilityChange = () => {
    if (document.hidden) {
      disconnect();
      options.onPause?.();
    } else if (!stopped && !socket && retryTimer === undefined) {
      connect();
    }
  };

  if (options.pauseWhenHidden) {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  if (!options.pauseWhenHidden || !document.hidden) connect();

  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    disconnect();
  };
}
