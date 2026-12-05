// One way to write a moment in Team Hub and Settings. The same kind of fact was written four ways in one area
// ("9/16/2026, 9:36:23 AM", "Aug 11, 2026 1:17 PM", "Nov 12, 2026 at 12:08 PM", "about 1 month ago"), one of
// them with seconds and none of them in the locale the team set in Settings → Business.
//
//   date            "Nov 12, 2026"            (en-GB: "12 Nov 2026")
//   date and time   "Nov 12, 2026 · 12:08 PM" (en-GB: "12 Nov 2026 · 12:08")

import { formatDistanceToNow } from 'date-fns';
import { getActiveMoneyContext } from '@/lib/utils';

export interface TeamDateOptions {
  /** BCP 47 locale. Defaults to the signed-in team's (set by TeamProvider), then en-US. */
  locale?: string;
  /** IANA time zone. Defaults to the browser's. */
  timeZone?: string;
}

type DateInput = string | number | Date | null | undefined;

const toDate = (value: DateInput): Date | null => {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

// Newer ICU data puts a narrow no-break space before "PM"; a plain space reads and copies the same everywhere.
const tidy = (formatted: string) => formatted.replace(/[\u202f\u00a0]/g, ' ');

const formatWith = (date: Date, parts: Intl.DateTimeFormatOptions, options: TeamDateOptions): string => {
  const locale = options.locale || getActiveMoneyContext().locale || 'en-US';
  try {
    return tidy(new Intl.DateTimeFormat(locale, { ...parts, timeZone: options.timeZone }).format(date));
  } catch {
    // A locale or zone the browser does not know must not blank the row.
    return tidy(new Intl.DateTimeFormat('en-US', parts).format(date));
  }
};

/** "Nov 12, 2026" in the team's locale. Empty for a missing or unreadable value. */
export function formatTeamDate(value: DateInput, options: TeamDateOptions = {}): string {
  const date = toDate(value);
  if (!date) return '';
  return formatWith(date, { month: 'short', day: 'numeric', year: 'numeric' }, options);
}

/** "Nov 12, 2026 · 12:08 PM" in the team's locale: never seconds. Empty for a missing or unreadable value. */
export function formatTeamDateTime(value: DateInput, options: TeamDateOptions = {}): string {
  const date = toDate(value);
  if (!date) return '';
  const time = formatWith(date, { hour: 'numeric', minute: '2-digit' }, options);
  return `${formatTeamDate(date, options)} · ${time}`;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The time on a feed row. Within a week "3 hours ago" is the useful answer; after that six rows in a row
 * read "about 1 month ago" and cannot be told apart, so the row shows the date. `title` always carries the
 * full date and time for a hover or a long press.
 */
export function feedTime(
  value: DateInput,
  options: TeamDateOptions & { now?: Date } = {},
): { text: string; title: string } {
  const date = toDate(value);
  if (!date) return { text: '', title: '' };
  const now = options.now ?? new Date();
  const title = formatTeamDateTime(date, options);
  if (Math.abs(now.getTime() - date.getTime()) < WEEK_MS) {
    return { text: formatDistanceToNow(date, { addSuffix: true }), title };
  }
  return { text: formatTeamDate(date, options), title };
}
