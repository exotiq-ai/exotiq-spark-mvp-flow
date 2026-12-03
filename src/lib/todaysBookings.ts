import { isCancelledStatus } from '@/lib/bookingStatus';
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
