import { format, isValid } from "date-fns";

/**
 * The line above the weekly digest card on the dashboard's "This week" view.
 *
 * A digest is generated once and kept, so the newest one can be weeks old. Under a tab called
 * "This week" an old digest must not pass for the current week: a current digest is headed
 * "Week of Nov 28 – Dec 5, 2026", an old one "Last digest: Nov 8 – 15, 2026".
 * Dates always carry the year (house rule: "MMM d, yyyy").
 */

/** A date-only value ("2026-11-08") is a calendar day, not UTC midnight: read it in local time. */
function parseDay(value: string | null | undefined): Date | null {
  if (!value) return null;
  const dayOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = dayOnly
    ? new Date(Number(dayOnly[1]), Number(dayOnly[2]) - 1, Number(dayOnly[3]))
    : new Date(value);
  return isValid(date) ? date : null;
}

/** "Nov 8 – 15, 2026", "Nov 28 – Dec 5, 2026", "Dec 28, 2026 – Jan 4, 2027", or "Nov 8, 2026" with no end. */
export function digestDateRange(weekStart: string, weekEnd?: string | null): string | null {
  const start = parseDay(weekStart);
  if (!start) return null;
  const end = parseDay(weekEnd);
  if (!end) return format(start, "MMM d, yyyy");
  if (start.getFullYear() !== end.getFullYear()) {
    return `${format(start, "MMM d, yyyy")} – ${format(end, "MMM d, yyyy")}`;
  }
  const sameMonth = start.getMonth() === end.getMonth();
  return `${format(start, "MMM d")} – ${format(end, sameMonth ? "d, yyyy" : "MMM d, yyyy")}`;
}

export function digestHeading(weekStart: string, weekEnd: string | null | undefined, stale: boolean): string {
  const range = digestDateRange(weekStart, weekEnd);
  if (!range) return "Last digest";
  return stale ? `Last digest: ${range}` : `Week of ${range}`;
}
