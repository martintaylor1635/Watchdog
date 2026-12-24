import { PLATE_LABEL } from '../api/types';

// How detections look in the video as well as in lists and forms.

export const PLATE_BACKGROUND = '#ffd600';

/** The same label always gets the same colour, across cameras and reloads. */
export function labelColor(label: string): string {
  let hash = 0;
  for (const char of label) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `hsl(${hash % 360} 85% 60%)`;
}

/** A model's label as people read it, such as "Traffic light". */
export function labelText(label: string): string {
  if (label === PLATE_LABEL) return 'Number plate';
  const words = label.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function confidenceText(confidence: number): string {
  return `${Math.round(confidence * 100)}%`;
}
