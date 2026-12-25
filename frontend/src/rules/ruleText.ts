import { PLATE_LABEL } from '../api/types';

const units = [
  { name: 'h', seconds: 3600 },
  { name: 'min', seconds: 60 },
  { name: 's', seconds: 1 },
];

/** A number of seconds in the units people use, such as "1 min 30 s". */
export function durationText(seconds: number): string {
  let rest = seconds;
  const parts: string[] = [];
  for (const unit of units) {
    // Only seconds can have a fraction; rounding hides what subtracting the
    // larger units adds to it, such as 30.099999999999994.
    const isLast = unit.seconds === 1;
    const count = isLast
      ? Number(rest.toFixed(3))
      : Math.floor(rest / unit.seconds);
    rest -= count * unit.seconds;
    if (count) parts.push(`${count} ${unit.name}`);
  }
  return parts.join(' ') || '0 s';
}

/** A label as it is called in a sentence: "a car", "an elephant". */
export function labelWithArticle(label: string): string {
  if (label === PLATE_LABEL) return 'a number plate';
  const name = label.replaceAll('_', ' ');
  return `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
}
