const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const utcDayFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const hourFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });

/** The viewer's locale, e.g. "Oct 24, 2026". */
export const formatDate = (value: Date | string | number): string =>
  dateFormat.format(new Date(value));

/** Date and short time in the viewer's locale. */
export const formatDateTime = (value: Date | string | number): string =>
  dateTimeFormat.format(new Date(value));

/** A UTC day (`YYYY-MM-DD`) as day and month, never shifted by the viewer's time zone. */
export const formatUtcDay = (day: string): string => utcDayFormat.format(new Date(day));

/** Hour and minute in the viewer's locale and time zone. */
export const formatHour = (value: Date | string | number): string =>
  hourFormat.format(new Date(value));

/** Time with seconds in the viewer's locale. */
export const formatTime = (value: Date | string | number): string =>
  timeFormat.format(new Date(value));
