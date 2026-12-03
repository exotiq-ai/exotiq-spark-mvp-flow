import { isCancelledStatus } from '@/lib/bookingStatus';
import { format } from 'date-fns';
import { lateReturnsAt, onRentBookingsAt } from '@/lib/fleetMetrics';

// "Today" on the bookings overview: a car not back from a rental that should have ended (a late
// return), a pickup that starts today, or a rental that is out right now. Cancelled, declined, refunded
// and lapsed bookings are not part of today's work, so they are left out of both the count and the
// schedule. Out and late are the same rules as Home and Pulse (src/lib/fleetMetrics.ts): a car that
// went out and is past its return time is still out.

/** Bookings → Overview's "Needs closing" list (bookings never picked up, `neverPickedUpAt`): `?view=`. */
export const NEVER_PICKED_UP_VIEW = 'never-picked-up';

export interface TodayBookingLike {
  status: string | null;
  start_date: string;
  end_date: string;
}

/** Checked out (`active`) and past its return time: the car is still out, and late. */
export function isLateReturn(b: TodayBookingLike, now: Date = new Date()): boolean {
  return b.status === 'active' && new Date(b.end_date) < now;
}

export function bookingsForToday<T extends TodayBookingLike>(bookings: T[], now: Date = new Date()): T[] {
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(now);
  dayEnd.setHours(23, 59, 59, 999);

  // Late returns lead: they are the cars that most need someone today.
  const late = lateReturnsAt(bookings, now);
  const lateIds = new Set(late);
  const rest = bookings
    .filter((b) => {
      if (lateIds.has(b) || isCancelledStatus(b.status)) return false;
      const start = new Date(b.start_date);
      const end = new Date(b.end_date);
      const startsToday = start >= dayStart && start <= dayEnd;
      const outNow = start <= now && end >= now;
      return startsToday || outNow;
    })
    .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());
  return [...late, ...rest];
}

/** Rentals out right now: on rent (confirmed or active, spanning this moment) plus late returns. */
export function countActiveRentals(bookings: TodayBookingLike[], now: Date = new Date()): number {
  return onRentBookingsAt(bookings, now).length + lateReturnsAt(bookings, now).length;
}

/** Where a row sits in Today's schedule. */
export type ScheduleGroup = 'today' | 'late' | 'out';

export const SCHEDULE_GROUP_LABEL: Record<ScheduleGroup, string> = {
  today: 'Today',
  late: 'Late returns',
  out: 'Out on rental',
};

export interface ScheduleRow<T> {
  booking: T;
  group: ScheduleGroup;
  /** The one time fact the row needs: "Pickup 2:00 PM", "Due back Nov 28, 2026 · 4 days late". */
  when: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Today's schedule as a schedule (council round 6). Today's pickups and returns come first in time
 * order; then late returns, each with the day it was due and how late it is (its pickup hour beside
 * "Late return" read as "due at noon today"); then the other cars out, by the day they come back.
 * Same bookings as `bookingsForToday`, so the count above the list does not change.
 */
export function todaysSchedule<T extends TodayBookingLike>(bookings: T[], now: Date = new Date()): ScheduleRow<T>[] {
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(now);
  dayEnd.setHours(23, 59, 59, 999);
  const isToday = (d: Date) => d >= dayStart && d <= dayEnd;

  const today: Array<ScheduleRow<T> & { at: number }> = [];
  const late: ScheduleRow<T>[] = [];
  const out: Array<ScheduleRow<T> & { at: number }> = [];

  for (const booking of bookingsForToday(bookings, now)) {
    const start = new Date(booking.start_date);
    const end = new Date(booking.end_date);
    if (isLateReturn(booking, now)) {
      const days = Math.floor((now.getTime() - end.getTime()) / DAY_MS);
      const lateBy = days >= 1 ? `${days} ${days === 1 ? 'day' : 'days'} late` : format(end, 'h:mm a');
      late.push({ booking, group: 'late', when: `Due back ${format(end, 'MMM d, yyyy')} · ${lateBy}` });
    } else if (isToday(end) && start < now) {
      today.push({ booking, group: 'today', when: `Return ${format(end, 'h:mm a')}`, at: end.getTime() });
    } else if (isToday(start)) {
      today.push({ booking, group: 'today', when: `Pickup ${format(start, 'h:mm a')}`, at: start.getTime() });
    } else {
      out.push({ booking, group: 'out', when: `Due back ${format(end, 'MMM d, yyyy')}`, at: end.getTime() });
    }
  }

  const byTime = (a: { at: number }, b: { at: number }) => a.at - b.at;
  const strip = ({ booking, group, when }: ScheduleRow<T>): ScheduleRow<T> => ({ booking, group, when });
  return [...today.sort(byTime).map(strip), ...late, ...out.sort(byTime).map(strip)];
}
