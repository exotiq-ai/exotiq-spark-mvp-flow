import { addDays, differenceInCalendarDays, startOfDay } from "date-fns";

/**
 * The days a forecast preset covers: today and the days after it, `days` in all, so "14 days" from Dec 2 is
 * Dec 2 – 15 (it was Dec 2 – 16, fifteen days: council round 8, fable-B R8-3).
 */
export function forecastPresetRange(days: number, today: Date = new Date()): { from: Date; to: Date } {
  const from = startOfDay(today);
  return { from, to: addDays(from, Math.max(1, Math.floor(days)) - 1) };
}

/** Calendar days in a range, both ends included; never less than one. */
export function forecastDayCount(from: Date, to: Date): number {
  return Math.max(1, differenceInCalendarDays(to, from) + 1);
}
