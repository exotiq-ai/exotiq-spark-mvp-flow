/**
 * Council round 3, area A2 (bookings calendar): cancelled, declined, refunded and lapsed bookings
 * are not drawn or counted like live ones, and the day tint has one meaning.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CALENDAR_BUSY_DAY,
  calendarSummary,
  calendarVisibleBookings,
  isBusyCalendarDay,
  isLiveCalendarBooking,
} from "@/lib/calendarBookings";
import { bookingsForToday } from "@/lib/todaysBookings";

const bk = (id: string, status: string | null, total_value = 100, vehicle_id: string | null = "car-1") => ({
  id,
  status,
  total_value,
  vehicle_id,
  start_date: "2026-03-02T10:00:00",
  end_date: "2026-03-04T10:00:00",
});

const month = [
  bk("live-1", "confirmed", 1200, "car-1"),
  bk("live-2", "pending", 800, "car-2"),
  bk("done", "completed", 500, "car-1"),
  bk("gone-1", "cancelled", 3000, "car-3"),
  bk("gone-2", "declined", 2000, "car-3"),
  bk("gone-3", "refunded", 1000, "car-4"),
  bk("gone-4", "payment_expired", 700, "car-5"),
];

describe("which bookings the calendar draws", () => {
  it("treats pending, confirmed, active and completed bookings as live", () => {
    for (const s of ["pending", "requested", "pending_documents", "pending_payment", "confirmed", "active", "completed"]) {
      expect(isLiveCalendarBooking({ status: s })).toBe(true);
    }
    for (const s of ["cancelled", "declined", "refunded", "payment_expired"]) {
      expect(isLiveCalendarBooking({ status: s })).toBe(false);
    }
  });

  it("leaves cancelled, declined, refunded and lapsed bookings out by default", () => {
    expect(calendarVisibleBookings(month, false).map((b) => b.id)).toEqual(["live-1", "live-2", "done"]);
  });

  it("brings them back, in place, when Show cancelled is on", () => {
    expect(calendarVisibleBookings(month, true).map((b) => b.id)).toEqual(month.map((b) => b.id));
  });

  it("agrees with the Overview tab's today list for bookings that span today", () => {
    const now = new Date("2026-03-03T12:00:00");
    const today = bookingsForToday(month, now).map((b) => b.id).sort();
    const calendar = calendarVisibleBookings(month, false).map((b) => b.id).sort();
    expect(calendar).toEqual(today);
  });
});

describe("the calendar's summary line", () => {
  it("counts bookings, money and cars from live bookings only", () => {
    expect(calendarSummary(calendarVisibleBookings(month, false))).toEqual({
      totalBookings: 3,
      totalRevenue: 2500,
      activeVehicles: 2,
      cancelledCount: 0,
    });
  });

  it("never adds a cancelled booking to the count or the total, even while it is shown", () => {
    const summary = calendarSummary(calendarVisibleBookings(month, true));
    expect(summary.totalBookings).toBe(3);
    expect(summary.totalRevenue).toBe(2500);
    expect(summary.activeVehicles).toBe(2);
    expect(summary.cancelledCount).toBe(4);
  });

  it("reads zero for a month of cancellations", () => {
    expect(calendarSummary([bk("x", "cancelled", 900)])).toMatchObject({ totalBookings: 0, totalRevenue: 0, activeVehicles: 0 });
  });
});

describe("the day tint", () => {
  it("means one thing: a busy day, at the number the legend states", () => {
    expect(CALENDAR_BUSY_DAY).toBe(5);
    expect([0, 1, 3, 4].map(isBusyCalendarDay)).toEqual([false, false, false, false]);
    expect([5, 9].map(isBusyCalendarDay)).toEqual([true, true]);
  });

  it("is the only density tint in the calendar, and the legend names it", () => {
    const src = readFileSync(resolve(__dirname, "../components/dashboard/BookingCalendar.tsx"), "utf8");
    expect(src).toContain("isBusyCalendarDay(");
    expect(src).toContain("{CALENDAR_BUSY_DAY}+ bookings");
    // The old three-step scale (5% / 10% / 15% of primary by count) is gone.
    expect(src).not.toMatch(/bookingsCount >= 3/);
  });
});

describe("the calendar component", () => {
  const src = readFileSync(resolve(__dirname, "../components/dashboard/BookingCalendar.tsx"), "utf8");

  it("filters through the shared rule and offers a Show cancelled chip", () => {
    expect(src).toContain("calendarVisibleBookings(");
    expect(src).toContain("calendarSummary(");
    expect(src).toMatch(/Show cancelled/);
  });

  it("keeps touch-size controls until lg", () => {
    expect(src).not.toMatch(/\bsm:(?:h|w|min-h)-(?:6|7|8|9|0)\b/);
    expect(src).not.toMatch(/\bmd:(?:h|w|min-h)-(?:6|7|8|9|0)\b/);
  });

  it("has no untyped bookings or vehicles", () => {
    expect(src).not.toMatch(/:\s*any\b/);
    expect(src).not.toMatch(/\bas any\b/);
  });
});
