// Mirrors backend/src/watchdog_app/domain.py and the HTTP and WebSocket
// formats of the back end. Times are ISO 8601 UTC strings.

/** Label of a plate that was read without a surrounding vehicle. */
export const PLATE_LABEL = 'license_plate';

/** Corners as fractions of the frame size, with the origin top left. */
export interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Detection {
  label: string;
  confidence: number;
  box: Box;
  model: string;
  /** Stable while the object stays in view; not reused until a restart. */
  track_id: number | null;
  /** Upper-case letters and digits only, set once the read is stable. */
  plate: string | null;
  plate_box: Box | null;
}

export interface CameraInput {
  name: string;
  url: string;
  enabled: boolean;
  models: string[];
  /** Labels to keep; empty keeps every label the models know. */
  labels: string[];
  confidence: number;
  anpr: boolean;
  max_fps: number;
  /** Correct the interlacing and the shape of analogue video. */
  analogue: boolean;
}

/** An ONVIF device that answered on the network. */
export interface FoundDevice {
  name: string;
  /** Its `onvif://` address, without a login. */
  url: string;
}

/** One picture size of one camera of an ONVIF device. */
export interface OnvifStream {
  profile: string;
  name: string;
  /** The camera behind it; recorders and encoders have several. */
  source: string;
  encoding: string | null;
  width: number | null;
  height: number | null;
}

export interface OnvifDevice {
  manufacturer: string;
  model: string;
  streams: OnvifStream[];
}

/** A video capture card of the machine that runs Watchdog. */
export interface CaptureDevice {
  name: string;
  url: string;
}

export interface Camera extends CameraInput {
  id: string;
}

export type CameraState = 'disabled' | 'connecting' | 'online' | 'error';

export interface CameraStatus {
  camera_id: string;
  state: CameraState;
  /** Explains an error. */
  message: string | null;
}

/** A camera as the API returns it. */
export interface CameraView extends Omit<Camera, 'url'> {
  /** With `***` instead of the password; null for viewers. */
  url: string | null;
  status: CameraStatus;
}

export interface AlertRuleInput {
  name: string;
  enabled: boolean;
  /** Cameras to watch; empty watches all of them. */
  camera_ids: string[];
  /** Labels to match; empty matches any label. */
  labels: string[];
  /** Plate globs such as `AB12*`; empty does not require a plate. */
  plates: string[];
  min_confidence: number;
  cooldown_seconds: number;
}

export interface AlertRule extends AlertRuleInput {
  id: string;
}

/** A detection that matched an alert rule. */
export interface Event {
  id: string;
  occurred_at: string;
  rule_id: string;
  rule_name: string;
  camera_id: string;
  camera_name: string;
  detection: Detection;
}

export interface EventPage {
  events: Event[];
  next_cursor: string | null;
}

export interface EventQuery {
  camera_id?: string;
  label?: string;
  /** Substring of the plate. */
  plate?: string;
  /** Only events at or before this time. */
  until?: string;
  limit?: number;
  cursor?: string;
}

export interface ModelInfo {
  name: string;
  labels: string[];
  builtin: boolean;
}

/** Viewers watch and look back; administrators do everything. */
export type Role = 'viewer' | 'admin';

/** Someone to give access, by exactly one of `email` and `user_id`. */
export type UserInput = { role: Role } & (
  { email: string } | { user_id: string }
);

/** Someone whom an administrator gave access. */
export interface User {
  id: string;
  email: string | null;
  /** The provider's ID; null until someone added by email signs in. */
  user_id: string | null;
  /** Null until the first login. */
  name: string | null;
  role: Role;
}

export interface UserList {
  users: User[];
  /** Emails and IDs from the server's settings, always administrators. */
  configured_admins: string[];
}

interface SessionLinks {
  login_url: string;
  logout_url: string;
}

export interface SignedOut extends SessionLinks {
  user: null;
  role: null;
}

export interface SignedIn extends SessionLinks {
  user: { id: string; name: string };
  /** Null when nobody gave them access. */
  role: Role | null;
}

/** Who is signed in, and where to sign in or out. */
export type Session = SignedOut | SignedIn;

export interface ApiErrorBody {
  error: { message: string; fields: Record<string, string> };
}

/** JSON header of a binary message on `/ws/cameras/{id}`. */
export interface FrameHeader {
  captured_at: string;
  width: number;
  height: number;
  fps: number;
  inference_ms: number;
  detections: Detection[];
}

/** Text message on `/ws/updates`. */
export type Update =
  | { type: 'event'; event: Event }
  | { type: 'camera'; status: CameraStatus }
  | { type: 'mqtt'; connected: boolean };
