import { isCancelledStatus } from '@/lib/bookingStatus';

// What the booking calendar draws and counts. A cancelled, declined, refunded or lapsed booking is
// not work to prepare for and not money, so it is left out of the grid, the count and the total —
// the same rule the Overview tab uses (src/lib/todaysBookings.ts). "Show cancelled" brings those
// bookings back into the grid, struck through; the count and the total still leave them out.

export interface CalendarBookingLike {
  status: string | null;
  vehicle_id?: string | null;
  total_value?: number | string | null;
}

/** A booking that still stands (pending, confirmed, active or completed). */
export const isLiveCalendarBooking = (booking: { status: string | null }): boolean =>
  !isCancelledStatus(booking.status);

/** The bookings the grid draws: live ones, plus the cancelled ones only when asked for. */
export function calendarVisibleBookings<T extends { status: string | null }>(
  bookings: T[],
  showCancelled: boolean,
): T[] {
  return showCancelled ? bookings : bookings.filter(isLiveCalendarBooking);
}

export interface CalendarSummary {
  totalBookings: number;
  totalRevenue: number;
  activeVehicles: number;
  /** Cancelled bookings in the list (shown or not): never part of the three figures above. */
  cancelledCount: number;
}

/** The line above the grid: bookings, their value and the cars involved, live bookings only. */
export function calendarSummary(bookings: CalendarBookingLike[]): CalendarSummary {
  const live = bookings.filter(isLiveCalendarBooking);
  return {
    totalBookings: live.length,
    totalRevenue: live.reduce((sum, b) => sum + Number(b.total_value || 0), 0),
    activeVehicles: new Set(live.map((b) => b.vehicle_id).filter(Boolean)).size,
    cancelledCount: bookings.length - live.length,
  };
}

/** From this many live bookings a day counts as busy. The legend states the same number. */
export const CALENDAR_BUSY_DAY = 5;

/** The day tint has one meaning: a busy day. Quieter days carry no tint, only their count. */
export const isBusyCalendarDay = (liveBookingCount: number): boolean =>
  liveBookingCount >= CALENDAR_BUSY_DAY;
