/**
 * Calendar dates for `<input type="date">`, in the user's own time zone.
 *
 * `new Date().toISOString().slice(0, 10)` is the UTC date. In the Americas in
 * the evening that is already tomorrow, and in Asia early in the morning it is
 * still yesterday, so a "today" default or a `max` built that way is a day off.
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** Today as yyyy-MM-dd, local time. */
export function todayInput(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * A stored timestamp as yyyy-MM-dd for a date input.
 *
 * Two kinds of value reach the dashboard: dates the web wrote as
 * `new Date('yyyy-MM-dd')`, which is exactly midnight UTC and means a calendar
 * day, and real timestamps the app recorded in the field. Reading the first in
 * local time would show the day before anywhere west of UTC, and reading the
 * second in UTC can show the day after. So an exact UTC midnight is taken as a
 * date, and anything else is read in local time.
 */
export function dateInputValue(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const utcMidnight =
    d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
  if (utcMidnight) return d.toISOString().slice(0, 10);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * yyyy-MM-dd from a date input, as an ISO timestamp at local noon.
 *
 * Noon rather than midnight so the stored instant falls on the same calendar
 * day in UTC for any offset within twelve hours, which keeps every reader
 * (server reports, exports, the app) on the day the person picked.
 */
export function dateInputToISO(input: string): string {
  const [y, m, d] = input.split('-').map(Number);
  if (!y || !m || !d) return input;
  return new Date(y, m - 1, d, 12, 0, 0, 0).toISOString();
}
