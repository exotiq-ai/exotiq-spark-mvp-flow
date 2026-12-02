import { isCancelledStatus } from '@/lib/bookingStatus';

// "Today" on the bookings overview: a pickup that starts today, or a rental that is out right now.
// Cancelled, declined, refunded and lapsed bookings are not part of today's work, so they are left out
// of both the count and the schedule.

export interface TodayBookingLike {
  status: string | null;
  start_date: string;
  end_date: string;
}

export function bookingsForToday<T extends TodayBookingLike>(bookings: T[], now: Date = new Date()): T[] {
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(now);
  dayEnd.setHours(23, 59, 59, 999);

  return bookings
    .filter((b) => {
      if (isCancelledStatus(b.status)) return false;
      const start = new Date(b.start_date);
      const end = new Date(b.end_date);
      const startsToday = start >= dayStart && start <= dayEnd;
      const outNow = start <= now && end >= now;
      return startsToday || outNow;
    })
    .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());
}

/** Rentals that are out right now: confirmed or active, and spanning this moment. */
export function countActiveRentals(bookings: TodayBookingLike[], now: Date = new Date()): number {
  return bookings.filter(
    (b) =>
      (b.status === 'confirmed' || b.status === 'active') &&
      new Date(b.start_date) <= now &&
      new Date(b.end_date) >= now,
  ).length;
}
