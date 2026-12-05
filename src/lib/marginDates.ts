import { endOfDay, format, parseISO, startOfDay } from "date-fns";

/**
 * A calendar day ("yyyy-MM-dd") from a Date's LOCAL parts. `toISOString().slice(0, 10)` cuts on the UTC day,
 * which west of UTC is already tomorrow in the evening, so "Last month" took in the 1st of this month
 * (round 11, sonnet-B R11-2). Use this for every date-only column and date field in Margin.
 */
export const localDay = (d: Date): string => format(d, "yyyy-MM-dd");

/** The local calendar day of a stored timestamp ("" when there is none), for CSV and date-only use. */
export const localDayOf = (value: string | null | undefined): string => (value ? localDay(new Date(value)) : "");

/** A date field's value ("yyyy-MM-dd") as that day's local midnight, as an instant, so it reads back as that day. */
export const localDayStartIso = (day: string): string => parseISO(day).toISOString();

/**
 * A chosen range covers whole days: From is the start of its day, To the end of its day. A "To" at local midnight
 * left that last day's bookings, payouts and deposits out while expenses kept it (round 11, sonnet-B R11-1).
 */
export const wholeDayRange = (start: Date, end: Date): { start: Date; end: Date } => ({
  start: startOfDay(start),
  end: endOfDay(end),
});
