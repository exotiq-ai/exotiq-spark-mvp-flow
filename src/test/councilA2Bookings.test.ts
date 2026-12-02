/**
 * Council round 1, area A2 (bookings): the rules behind the calendar's conflict marks, the
 * "today" count on the bookings overview, and the payment status shown on the Payments tab.
 */
import { describe, it, expect } from "vitest";
import {
  countsTowardConflict,
  findOverlappingBookingIds,
  dayHasBookingConflict,
} from "@/lib/conflictDetection";
import { bookingsForToday, countActiveRentals } from "@/lib/todaysBookings";
import {
  getPaymentDueStatus,
  isPaymentOverdue,
  sortOutstandingPayments,
  type PaymentDueInput,
} from "@/lib/paymentDueStatus";

const bk = (
  id: string,
  vehicle_id: string | null,
  start_date: string,
  end_date: string,
  status: string | null = "confirmed",
) => ({ id, vehicle_id, start_date, end_date, status });

describe("calendar conflicts", () => {
  it("counts only bookings that still hold the car", () => {
    expect(countsTowardConflict("confirmed")).toBe(true);
    expect(countsTowardConflict("pending")).toBe(true);
    expect(countsTowardConflict("active")).toBe(true);
    for (const s of ["cancelled", "completed", "declined", "refunded", "payment_expired"]) {
      expect(countsTowardConflict(s)).toBe(false);
    }
  });

  it("flags two live bookings that overlap on the same car", () => {
    const ids = findOverlappingBookingIds([
      bk("a", "car-1", "2026-03-01T10:00:00Z", "2026-03-04T10:00:00Z"),
      bk("b", "car-1", "2026-03-03T10:00:00Z", "2026-03-06T10:00:00Z"),
      bk("c", "car-2", "2026-03-03T10:00:00Z", "2026-03-06T10:00:00Z"),
    ]);
    expect([...ids].sort()).toEqual(["a", "b"]);
  });

  it("does not flag a cancelled booking that was replaced by a new one", () => {
    const ids = findOverlappingBookingIds([
      bk("old", "car-1", "2026-03-01T10:00:00Z", "2026-03-04T10:00:00Z", "cancelled"),
      bk("new", "car-1", "2026-03-01T10:00:00Z", "2026-03-04T10:00:00Z", "confirmed"),
      bk("done", "car-1", "2026-03-02T10:00:00Z", "2026-03-03T10:00:00Z", "completed"),
    ]);
    expect(ids.size).toBe(0);
  });

  it("does not flag a back-to-back handover (one ends when the next starts)", () => {
    const ids = findOverlappingBookingIds([
      bk("a", "car-1", "2026-03-01T10:00:00Z", "2026-03-04T10:00:00Z"),
      bk("b", "car-1", "2026-03-04T10:00:00Z", "2026-03-06T10:00:00Z"),
    ]);
    expect(ids.size).toBe(0);
  });

  it("ignores bookings with no car", () => {
    const ids = findOverlappingBookingIds([
      bk("a", null, "2026-03-01T10:00:00Z", "2026-03-04T10:00:00Z"),
      bk("b", null, "2026-03-02T10:00:00Z", "2026-03-06T10:00:00Z"),
    ]);
    expect(ids.size).toBe(0);
  });

  it("marks a day only when two live bookings for one car truly overlap", () => {
    const live = [
      bk("a", "car-1", "2026-03-01T10:00:00Z", "2026-03-04T10:00:00Z"),
      bk("b", "car-1", "2026-03-03T10:00:00Z", "2026-03-06T10:00:00Z"),
    ];
    expect(dayHasBookingConflict(live)).toBe(true);

    // Same day, same car, but the first was cancelled.
    expect(
      dayHasBookingConflict([
        bk("a", "car-1", "2026-03-01T10:00:00Z", "2026-03-04T10:00:00Z", "cancelled"),
        bk("b", "car-1", "2026-03-03T10:00:00Z", "2026-03-06T10:00:00Z"),
      ]),
    ).toBe(false);

    // Return in the morning, next pickup in the afternoon: a turnaround, not a conflict.
    expect(
      dayHasBookingConflict([
        bk("a", "car-1", "2026-03-01T10:00:00Z", "2026-03-04T09:00:00Z"),
        bk("b", "car-1", "2026-03-04T15:00:00Z", "2026-03-06T10:00:00Z"),
      ]),
    ).toBe(false);

    // Two different cars on the same day.
    expect(
      dayHasBookingConflict([
        bk("a", "car-1", "2026-03-01T10:00:00Z", "2026-03-04T10:00:00Z"),
        bk("b", "car-2", "2026-03-01T10:00:00Z", "2026-03-04T10:00:00Z"),
      ]),
    ).toBe(false);
  });
});

describe("today's bookings", () => {
  const now = new Date(2026, 2, 10, 12, 0, 0); // 10 Mar 2026, noon local
  const at = (d: number, h: number) => new Date(2026, 2, d, h, 0, 0).toISOString();

  it("includes pickups today and rentals that are out right now", () => {
    const list = bookingsForToday(
      [
        bk("pickup", "car-1", at(10, 15), at(12, 15)),
        bk("out", "car-2", at(8, 9), at(11, 9)),
        bk("tomorrow", "car-3", at(11, 9), at(12, 9)),
        bk("ended", "car-4", at(7, 9), at(9, 9)),
      ],
      now,
    );
    expect(list.map((b) => b.id)).toEqual(["out", "pickup"]);
  });

  it("leaves out cancelled, declined, refunded and lapsed bookings", () => {
    const list = bookingsForToday(
      [
        bk("c1", "car-1", at(10, 15), at(12, 15), "cancelled"),
        bk("c2", "car-2", at(10, 16), at(12, 15), "declined"),
        bk("c3", "car-3", at(10, 17), at(12, 15), "refunded"),
        bk("c4", "car-4", at(10, 18), at(12, 15), "payment_expired"),
        bk("ok", "car-5", at(10, 19), at(12, 15), "pending"),
      ],
      now,
    );
    expect(list.map((b) => b.id)).toEqual(["ok"]);
  });

  it("counts active rentals as confirmed or active bookings spanning now", () => {
    expect(
      countActiveRentals(
        [
          bk("a", "car-1", at(8, 9), at(11, 9), "confirmed"),
          bk("b", "car-2", at(8, 9), at(11, 9), "active"),
          bk("c", "car-3", at(8, 9), at(11, 9), "cancelled"),
          bk("d", "car-4", at(8, 9), at(11, 9), "pending"),
          bk("e", "car-5", at(11, 9), at(12, 9), "confirmed"),
        ],
        now,
      ),
    ).toBe(2);
  });
});

describe("payment status on the Payments tab", () => {
  const now = new Date("2026-03-10T12:00:00Z");
  const base: PaymentDueInput = {
    start_date: "2026-03-20T10:00:00Z",
    isMarketplace: false,
    payment_due_at: null,
    depositPaid: false,
    balancePaid: false,
    hasActiveHold: false,
  };

  it("is pending while the pickup is still ahead", () => {
    expect(isPaymentOverdue(base, now)).toBe(false);
    expect(getPaymentDueStatus(base, now)).toBe("pending");
  });

  it("is overdue once the pickup has passed with nothing paid", () => {
    const b = { ...base, start_date: "2026-03-01T10:00:00Z" };
    expect(isPaymentOverdue(b, now)).toBe(true);
    expect(getPaymentDueStatus(b, now)).toBe("overdue");
  });

  it("shows deposit paid (not overdue) when the deposit is in", () => {
    const b = { ...base, start_date: "2026-03-01T10:00:00Z", depositPaid: true };
    expect(isPaymentOverdue(b, now)).toBe(false);
    expect(getPaymentDueStatus(b, now)).toBe("deposit_paid");
  });

  it("uses the payment deadline for booking-site bookings, even when pickup is ahead", () => {
    const lapsed = { ...base, isMarketplace: true, payment_due_at: "2026-03-09T12:00:00Z" };
    expect(isPaymentOverdue(lapsed, now)).toBe(true);
    expect(getPaymentDueStatus(lapsed, now)).toBe("overdue");

    const open = { ...base, isMarketplace: true, payment_due_at: "2026-03-11T12:00:00Z", start_date: "2026-03-01T10:00:00Z" };
    expect(isPaymentOverdue(open, now)).toBe(false);
    expect(getPaymentDueStatus(open, now)).toBe("pending");
  });

  it("puts a hold or a paid balance ahead of everything else, and never calls them overdue", () => {
    const past = { ...base, start_date: "2026-03-01T10:00:00Z" };
    expect(getPaymentDueStatus({ ...past, hasActiveHold: true }, now)).toBe("hold_active");
    expect(isPaymentOverdue({ ...past, hasActiveHold: true }, now)).toBe(false);
    expect(getPaymentDueStatus({ ...past, balancePaid: true }, now)).toBe("paid");
    expect(isPaymentOverdue({ ...past, balancePaid: true }, now)).toBe(false);
  });

  it("gives the totals and the badge the same answer for every row", () => {
    const rows: PaymentDueInput[] = [
      base,
      { ...base, start_date: "2026-03-01T10:00:00Z" },
      { ...base, start_date: "2026-03-01T10:00:00Z", depositPaid: true },
      { ...base, isMarketplace: true, payment_due_at: "2026-03-09T12:00:00Z" },
      { ...base, isMarketplace: true, payment_due_at: "2026-03-11T12:00:00Z" },
      { ...base, start_date: "2026-03-01T10:00:00Z", hasActiveHold: true },
    ];
    for (const r of rows) {
      expect(getPaymentDueStatus(r, now) === "overdue").toBe(isPaymentOverdue(r, now));
    }
  });

  it("sorts overdue first (longest overdue on top), then the rest by what is due soonest", () => {
    const rows = [
      { id: "later", ...base, start_date: "2026-04-01T10:00:00Z" },
      { id: "overdue-recent", ...base, start_date: "2026-03-08T10:00:00Z" },
      { id: "soon", ...base, start_date: "2026-03-12T10:00:00Z" },
      { id: "overdue-old", ...base, start_date: "2026-01-05T10:00:00Z" },
      { id: "lapsed-link", ...base, isMarketplace: true, payment_due_at: "2026-02-01T10:00:00Z" },
    ];
    expect(sortOutstandingPayments(rows, now).map((r) => r.id)).toEqual([
      "overdue-old",
      "lapsed-link",
      "overdue-recent",
      "soon",
      "later",
    ]);
    // The input is left untouched.
    expect(rows[0].id).toBe("later");
  });
});
