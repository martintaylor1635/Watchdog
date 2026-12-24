const timeOnly = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
const dayAndTime = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});
const weekday = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const weekdayAndYear = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'full',
});
const exact = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'full',
  timeStyle: 'medium',
});

/** Short local time: the time alone for today, with the date otherwise. */
export function shortTime(iso: string): string {
  const date = new Date(iso);
  return isSameDay(date, new Date())
    ? timeOnly.format(date)
    : dayAndTime.format(date);
}

/** Local time without the date, for where the day is already clear. */
export function clockTime(iso: string): string {
  return timeOnly.format(new Date(iso));
}

export function exactTime(iso: string): string {
  return exact.format(new Date(iso));
}

/** Names the local day: "Today", "Yesterday" or the date. */
export function dayName(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  if (isSameDay(date, today)) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (isSameDay(date, yesterday)) return 'Yesterday';
  return date.getFullYear() === today.getFullYear()
    ? weekday.format(date)
    : weekdayAndYear.format(date);
}

function isSameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}
