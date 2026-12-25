import { reportAccessRefused } from '../session/accessRefused';
import type {
  AlertRule,
  AlertRuleInput,
  ApiErrorBody,
  CameraInput,
  CameraView,
  CaptureDevice,
  EventPage,
  EventQuery,
  FoundDevice,
  ModelInfo,
  OnvifDevice,
  Session,
  User,
  UserInput,
  UserList,
  Role,
} from './types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Validation messages by field name; empty for other errors. */
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const init: RequestInit =
    body === undefined
      ? { method }
      : {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        };
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError('Cannot reach the Watchdog server.', 0);
  }
  if (response.status === 401 || response.status === 403) {
    reportAccessRefused();
  }
  if (!response.ok) throw await errorFrom(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function errorFrom(response: Response): Promise<ApiError> {
  try {
    const { error } = (await response.json()) as ApiErrorBody;
    return new ApiError(error.message, response.status, error.fields);
  } catch {
    return new ApiError(
      `The server answered ${response.status} ${response.statusText}.`,
      response.status,
    );
  }
}

function queryString(query: EventQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

export const api = {
  getSession: () => request<Session>('GET', '/api/session'),
  listCameras: () => request<CameraView[]>('GET', '/api/cameras'),
  createCamera: (input: CameraInput) =>
    request<CameraView>('POST', '/api/cameras', input),
  updateCamera: (id: string, changes: Partial<CameraInput>) =>
    request<CameraView>(
      'PATCH',
      `/api/cameras/${encodeURIComponent(id)}`,
      changes,
    ),
  deleteCamera: (id: string) =>
    request<undefined>('DELETE', `/api/cameras/${encodeURIComponent(id)}`),
  findOnvifDevices: () => request<FoundDevice[]>('GET', '/api/onvif/devices'),
  describeOnvifDevice: (url: string) =>
    request<OnvifDevice>('POST', '/api/onvif/streams', { url }),
  listCaptureDevices: () =>
    request<CaptureDevice[]>('GET', '/api/capture-devices'),
  listModels: () => request<ModelInfo[]>('GET', '/api/models'),
  listRules: () => request<AlertRule[]>('GET', '/api/rules'),
  createRule: (input: AlertRuleInput) =>
    request<AlertRule>('POST', '/api/rules', input),
  updateRule: (id: string, changes: Partial<AlertRuleInput>) =>
    request<AlertRule>(
      'PATCH',
      `/api/rules/${encodeURIComponent(id)}`,
      changes,
    ),
  deleteRule: (id: string) =>
    request<undefined>('DELETE', `/api/rules/${encodeURIComponent(id)}`),
  listUsers: () => request<UserList>('GET', '/api/users'),
  createUser: (input: UserInput) => request<User>('POST', '/api/users', input),
  updateUser: (id: string, changes: { role: Role }) =>
    request<User>('PATCH', `/api/users/${encodeURIComponent(id)}`, changes),
  deleteUser: (id: string) =>
    request<undefined>('DELETE', `/api/users/${encodeURIComponent(id)}`),
  listEvents: (query: EventQuery) =>
    request<EventPage>('GET', `/api/events${queryString(query)}`),
};

export function snapshotUrl(eventId: string): string {
  return `/api/events/${encodeURIComponent(eventId)}/snapshot`;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** What the server says about single fields; empty for other errors. */
export function fieldMessages(error: unknown): string {
  return error instanceof ApiError ? Object.values(error.fields).join(' ') : '';
}
