/**
 * Cairo-timezone date helpers. SUMM deadlines are Egyptian calendar
 * dates, so "today" and "days left" must follow Africa/Cairo — not the
 * student's device timezone and not UTC (which flips the day at 02:00
 * Cairo time and used to hide/expire opportunities a day early).
 */

export const CAIRO_TIME_ZONE = "Africa/Cairo";

/** YYYY-MM-DD calendar key for an instant, in Cairo time. */
export function cairoDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CAIRO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Today's YYYY-MM-DD in Cairo. */
export function cairoTodayKey(): string {
  return cairoDateKey(new Date());
}

/** Current calendar year in Cairo (birth-year upper bound). */
export function cairoYear(): number {
  return Number(cairoTodayKey().slice(0, 4));
}

/** Whole days between two YYYY-MM-DD keys (b - a), timezone-free. */
export function dateKeyDiffDays(a: string, b: string): number {
  const toUtc = (key: string) => {
    const [year, month, day] = key.slice(0, 10).split("-").map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/** Days left until a YYYY-MM-DD deadline, counted in Cairo days. */
export function cairoDaysLeft(deadline: string): number {
  return dateKeyDiffDays(cairoTodayKey(), deadline.slice(0, 10));
}

/** YYYY-MM-DD key shifted by whole days (calendar arithmetic). */
export function shiftDateKey(key: string, days: number): string {
  const [year, month, day] = key.slice(0, 10).split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return shifted.toISOString().slice(0, 10);
}
