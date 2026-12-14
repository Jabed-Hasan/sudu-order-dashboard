import { addDays, daysBetween, todayIn } from '@shared/dates';

/** Today's date (YYYY-MM-DD) in the browser's own time zone. Used until the API reports the plant's date. */
export const localToday = (): string => todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone);

const utc = (isoDate: string) => new Date(`${isoDate}T00:00:00Z`);
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayMonthFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekdayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const stampFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** "24 Mar 2026". Calendar dates are formatted in UTC so they never shift a day. */
export const formatDate = (isoDate: string): string => dateFormat.format(utc(isoDate));
/** "Tue 24 Mar". */
export const formatShort = (isoDate: string): string => shortFormat.format(utc(isoDate));
/** "24 Mar". */
export const formatDayMonth = (isoDate: string): string => dayMonthFormat.format(utc(isoDate));
/** "Tue". */
export const formatWeekday = (isoDate: string): string => weekdayFormat.format(utc(isoDate));
/** "24". */
export const dayOfMonth = (isoDate: string): string => String(utc(isoDate).getUTCDate());
/** "10 Mar, 14:05" in the viewer's time zone, for timestamps. */
export const formatStamp = (isoTimestamp: string): string => stampFormat.format(new Date(isoTimestamp));

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** How the due date reads next to an open order: "Due today", "in 3 days", "2 days late". */
export function describeDue(dueDate: string, today: string): string {
  const days = daysBetween(today, dueDate);
  if (days < 0) return `${plural(-days, 'day')} late`;
  if (days === 0) return 'Due today';
  return `in ${plural(days, 'day')}`;
}

/** The last day of the month containing `isoDate`. */
export function endOfMonth(isoDate: string): string {
  const date = utc(isoDate);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
}

export { addDays };
