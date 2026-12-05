import { format, isValid } from 'date-fns';

/**
 * The weekly digest on the dashboard is generated once and kept, so it can be weeks old.
 * These two rules keep it honest: say which dates it covers, and say when it is no longer
 * about the latest week.
 */

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** "Nov 8 – 15", "Nov 28 – Dec 5", or "Week of Nov 8" when the end date is unknown. */
export function digestWeekLabel(weekStart: string, weekEnd?: string | null): string {
  const start = new Date(weekStart);
  if (!isValid(start)) return 'Last digest';
  const end = weekEnd ? new Date(weekEnd) : null;
  if (!end || !isValid(end)) return `Week of ${format(start, 'MMM d')}`;
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  return `${format(start, 'MMM d')} – ${format(end, sameMonth ? 'd' : 'MMM d')}`;
}

/**
 * True once a newer full week exists: more than seven days have passed since the week the
 * digest covers ended. An unreadable date counts as stale, so old figures are never shown as current.
 */
export function isDigestStale(weekStart: string, weekEnd: string | null | undefined, now: Date = new Date()): boolean {
  const start = new Date(weekStart);
  if (!isValid(start)) return true;
  const parsedEnd = weekEnd ? new Date(weekEnd) : null;
  const end = parsedEnd && isValid(parsedEnd) ? parsedEnd : new Date(start.getTime() + WEEK_MS);
  return now.getTime() - end.getTime() > WEEK_MS;
}
