import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { CameraStatus, CameraView, Event, Update } from '../api/types';
import { keepSocketOpen } from '../live/socket';

type EventListener = (event: Event) => void;

interface Updates {
  /** Whether `/ws/updates` is open, so the shown state is current. */
  connected: boolean;
  /** Null until the server has said. */
  mqttConnected: boolean | null;
  statuses: ReadonlyMap<string, CameraStatus>;
  /**
   * Grows each time the socket opens, the first time included; events that
   * occurred before were not sent.
   */
  openings: number;
  /** Grows on every reconnect; data fetched before it may have missed events. */
  reconnects: number;
  subscribeToEvents: (listener: EventListener) => () => void;
}

const UpdatesContext = createContext<Updates | null>(null);

export function UpdatesProvider({ children }: { children: ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [mqttConnected, setMqttConnected] = useState<boolean | null>(null);
  const [statuses, setStatuses] = useState<ReadonlyMap<string, CameraStatus>>(
    new Map(),
  );
  const [openings, setOpenings] = useState(0);
  const reconnects = Math.max(0, openings - 1);
  const listeners = useRef(new Set<EventListener>());

  useEffect(() => {
    return keepSocketOpen({
      path: '/ws/updates',
      binary: false,
      pauseWhenHidden: false,
      onOpen: () => {
        setConnected(true);
        setOpenings((count) => count + 1);
      },
      onClose: () => {
        setConnected(false);
      },
      onMessage: (data) => {
        if (typeof data !== 'string') return;
        const update = JSON.parse(data) as Update;
        switch (update.type) {
          case 'event':
            for (const listener of listeners.current) listener(update.event);
            break;
          case 'camera':
            setStatuses((current) =>
              new Map(current).set(update.status.camera_id, update.status),
            );
            break;
          case 'mqtt':
            setMqttConnected(update.connected);
            break;
        }
      },
    });
  }, []);

  const subscribeToEvents = useCallback((listener: EventListener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const value = useMemo(
    () => ({
      connected,
      mqttConnected,
      statuses,
      openings,
      reconnects,
      subscribeToEvents,
    }),
    [
      connected,
      mqttConnected,
      statuses,
      openings,
      reconnects,
      subscribeToEvents,
    ],
  );
  return <UpdatesContext value={value}>{children}</UpdatesContext>;
}

/** The newest status: live updates win over the one fetched with the camera. */
export function newestStatus(
  camera: CameraView,
  { statuses }: Pick<Updates, 'statuses'>,
): CameraStatus {
  return statuses.get(camera.id) ?? camera.status;
}

export function useCameraStatus(camera: CameraView): CameraStatus {
  return newestStatus(camera, useUpdates());
}

export function useUpdates(): Updates {
  const updates = use(UpdatesContext);
  if (!updates) throw new Error('useUpdates needs an UpdatesProvider.');
  return updates;
}
