/** Business days are Asia/Kolkata (+05:30), with no daylight saving. */

const IST_OFFSET = "+05:30";
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-12-01" → start of that day in Kolkata, as a Date. Null if the text is not a date. */
export function istDayStart(day: string): Date | null {
  if (!DAY.test(day)) return null;
  const d = new Date(`${day}T00:00:00.000${IST_OFFSET}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** End of that day in Kolkata (inclusive upper bound for a filter). */
export function istDayEnd(day: string): Date | null {
  if (!DAY.test(day)) return null;
  const d = new Date(`${day}T23:59:59.999${IST_OFFSET}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Today's date in Kolkata as "YYYY-MM-DD". */
export function istToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Whole days from `then` until now (0 = today). */
export function daysSince(then: Date): number {
  return Math.floor((Date.now() - then.getTime()) / 86_400_000);
}
