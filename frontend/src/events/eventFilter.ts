import type { Event } from '../api/types';

export interface EventFilter {
  cameraId: string;
  label: string;
  /** Substring of the plate as typed; empty means any event. */
  plate: string;
}

export const noFilter: EventFilter = { cameraId: '', label: '', plate: '' };

/**
 * Plates are stored as upper-case letters and digits only, so what people
 * type ("ab 12-c") is reduced to that before it is compared or sent.
 */
export function normalizePlate(plate: string): string {
  return plate.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/** Same test the server applies to GET /api/events, for live events. */
export function matchesEventFilter(event: Event, filter: EventFilter): boolean {
  if (filter.cameraId && event.camera_id !== filter.cameraId) return false;
  if (filter.label && event.detection.label !== filter.label) return false;
  const plate = normalizePlate(filter.plate);
  return !plate || (event.detection.plate ?? '').includes(plate);
}
