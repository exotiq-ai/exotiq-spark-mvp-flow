/**
 * fleetMetrics — single source of truth for dashboard KPI definitions.
 *
 * All dashboard components (Daily Brief, Weekly Digest, KPI Rail, Pulse Strip,
 * Today Snapshot) MUST route through these helpers instead of inlining status
 * filters. Every drift between filters is a defect: two cells that mean the
 * same thing must return the same number.
 *
 * Concepts:
 *   • On-rent  — vehicle is out with a paying customer right now.
 *                Statuses: 'confirmed' | 'active'. `pending` is not booked,
 *                `completed` has been returned.
 *   • Pickups  — a booking whose start_date is that day (leading indicator,
 *                includes `pending` so ops can prep even unconfirmed slots).
 *   • Returns  — a booking whose end_date is that day (`confirmed | active`).
 *   • Booked   — Σ total_value of pickups on that day. Cash not yet received.
 *   • Collected — Σ payments.amount whose transaction_date is that day.
 *                 This is the cash number.
 */

export const ON_RENT_STATUSES = ['confirmed', 'active'] as const;
export const PICKUP_STATUSES = ['confirmed', 'pending', 'active'] as const;
export const RETURN_STATUSES = ['confirmed', 'active'] as const;

type Statusish = string | null | undefined;

interface BookingLike {
  status?: Statusish;
  start_date: string | Date;
  end_date: string | Date;
  vehicle_id?: string | null;
  total_value?: number | string | null;
}

interface PaymentLike {
  transaction_date?: string | Date | null;
  amount?: number | string | null;
}

const asDate = (v: string | Date) => (v instanceof Date ? v : new Date(v));
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '0'));
  return Number.isFinite(n) ? n : 0;
};

export const isOnRentStatus = (s: Statusish): boolean =>
  (ON_RENT_STATUSES as readonly string[]).includes(String(s ?? ''));

export const isPickupStatus = (s: Statusish): boolean =>
  (PICKUP_STATUSES as readonly string[]).includes(String(s ?? ''));

export const isReturnStatus = (s: Statusish): boolean =>
  (RETURN_STATUSES as readonly string[]).includes(String(s ?? ''));

/** True when the booking is on-rent at instant `at`. */
export const isOnRentAt = (b: BookingLike, at: Date): boolean =>
  isOnRentStatus(b.status) && asDate(b.start_date) <= at && asDate(b.end_date) >= at;

export const isSameDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/** Unique vehicle ids on-rent at `at`. */
export const onRentVehicleIdsAt = (bookings: BookingLike[], at: Date): Set<string> => {
  const ids = new Set<string>();
  for (const b of bookings) {
    if (!isOnRentAt(b, at)) continue;
    if (b.vehicle_id) ids.add(b.vehicle_id);
  }
  return ids;
};

/** Bookings whose pickup (start) falls on `day`. */
export const pickupsOnDay = <T extends BookingLike>(bookings: T[], day: Date): T[] =>
  bookings.filter(
    (b) => isPickupStatus(b.status) && isSameDay(asDate(b.start_date), day),
  );

/** Bookings whose return (end) falls on `day`. */
export const returnsOnDay = <T extends BookingLike>(bookings: T[], day: Date): T[] =>
  bookings.filter(
    (b) => isReturnStatus(b.status) && isSameDay(asDate(b.end_date), day),
  );

/** Σ total_value of pickups on `day`. Leading indicator; not cash. */
export const sumBookedForPickupsOn = (bookings: BookingLike[], day: Date): number =>
  pickupsOnDay(bookings, day).reduce((sum, b) => sum + num(b.total_value), 0);

/** Σ payments.amount whose transaction_date is on `day`. Cash collected. */
export const sumCollectedOnDay = (payments: PaymentLike[], day: Date): number => {
  const dayStart = new Date(day);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(day);
  dayEnd.setHours(23, 59, 59, 999);
  let total = 0;
  for (const p of payments) {
    if (!p.transaction_date) continue;
    const td = asDate(p.transaction_date);
    if (td >= dayStart && td <= dayEnd) total += num(p.amount);
  }
  return total;
};

// ─────────────────────────────────────────────────────────────────────────────
// Pulse / FleetCopilot definitions (council round 1). Pulse showed "Vehicles Out
// 0" above a list titled "Vehicles Out 3", a donut with its own "Booked" rule,
// and an Attention tab that counted one stale booking as both a late return and
// a pending pickup. Every one of those now reads from the helpers below.
//
//   • Out now      — on rent at this instant (isOnRentAt): the rental has started
//                    and its end has not passed.
//   • Late return  — a car that actually went out (checked out, status `active`)
//                    and whose return time HAS passed. It is not "on rent" and not
//                    a pickup; it gets its own heading and count, and it IS out:
//                    the car is off the lot, so it is never counted as available.
//   • Never picked up — a `confirmed` booking whose dates have passed without a
//                    check-out. No car is out, so it is not a late return (round 2:
//                    "Vehicles out 0 of 54" beside "Late returns 465"); it is a
//                    booking to close or cancel.
//   • Awaiting check-out — a confirmed pickup due earlier today that has not
//                    been checked out (`active` is set at check-out).
// A booking is in at most one of these four.
// ─────────────────────────────────────────────────────────────────────────────

interface VehicleLike {
  id: string;
  status?: Statusish;
}

/** Bookings on rent at `at`: the same rule as `onRentVehicleIdsAt`. */
export const onRentBookingsAt = <T extends BookingLike>(bookings: readonly T[], at: Date): T[] =>
  bookings.filter((b) => isOnRentAt(b, at));

const newestEndFirst = <T extends BookingLike>(a: T, b: T): number =>
  asDate(b.end_date).getTime() - asDate(a.end_date).getTime();

/**
 * Late returns at `at`: checked out (`active`) and the return time has passed.
 * Most recently due first, so the newest problem leads the list.
 */
export const lateReturnsAt = <T extends BookingLike>(bookings: readonly T[], at: Date): T[] =>
  bookings.filter((b) => b.status === 'active' && asDate(b.end_date) < at).sort(newestEndFirst);

/**
 * Never picked up at `at`: still `confirmed` (no check-out was recorded) and the rental dates have
 * passed. The car did not go out; the booking needs closing or cancelling. Most recent first.
 */
export const neverPickedUpAt = <T extends BookingLike>(bookings: readonly T[], at: Date): T[] =>
  bookings.filter((b) => b.status === 'confirmed' && asDate(b.end_date) < at).sort(newestEndFirst);

/** Confirmed pickups due earlier today that have not been checked out yet. */
export const pickupsAwaitingCheckoutAt = <T extends BookingLike>(bookings: readonly T[], at: Date): T[] =>
  bookings.filter((b) => {
    const start = asDate(b.start_date);
    return b.status === 'confirmed' && isSameDay(start, at) && start <= at && asDate(b.end_date) >= at;
  });

/** Today's pickups split into checked out (`active`) and still to go. */
export const pickupProgressOnDay = (bookings: BookingLike[], day: Date) => {
  const all = pickupsOnDay(bookings, day);
  const pickedUp = all.filter((b) => b.status === 'active').length;
  return { total: all.length, pickedUp, toGo: all.length - pickedUp };
};

/** Today's returns (still out or already completed) split into completed and still to go. */
export const returnProgressOnDay = (bookings: readonly BookingLike[], day: Date) => {
  const due = bookings.filter(
    (b) => (isReturnStatus(b.status) || b.status === 'completed') && isSameDay(asDate(b.end_date), day),
  );
  const completed = due.filter((b) => b.status === 'completed').length;
  return { total: due.length, completed, toGo: due.length - completed };
};

export interface FleetStatusCounts {
  /** Operational fleet: every vehicle that is not retired. */
  total: number;
  /** Vehicles on rent at this instant (the rental has started and its end has not passed). */
  onRent: number;
  /**
   * Vehicles checked out whose return time has passed (`lateReturnsAt`). The car is not in the lot, so it
   * is out and never "available" (round 3: "Available 52" beside "Late returns 1 · Audi S8 · 7d late").
   */
  late: number;
  /** Vehicles off the lot: onRent + late. */
  out: number;
  /** Vehicles in maintenance and not out. */
  maintenance: number;
  /** total − out − maintenance. */
  available: number;
  /** Share of the operational fleet on rent right now, 0–100, whole number. */
  onRentPct: number;
  /** Share of the operational fleet off the lot right now (on rent or late), 0–100, whole number. */
  outPct: number;
}

/**
 * One fleet split for Pulse (tile, rows, list badge), the home donut and FleetCopilot Insights.
 * Always sums to `total`: onRent + late + maintenance + available. A car both on rent and late on two
 * bookings counts once, as on rent.
 */
export const fleetStatusCounts = (
  vehicles: readonly VehicleLike[],
  bookings: BookingLike[],
  at: Date,
): FleetStatusCounts => {
  const operational = vehicles.filter((v) => v.status !== 'retired');
  const operationalIds = new Set(operational.map((v) => v.id));
  const onRentIds = new Set([...onRentVehicleIdsAt(bookings, at)].filter((id) => operationalIds.has(id)));
  const lateIds = new Set(
    lateReturnsAt(bookings, at)
      .map((b) => b.vehicle_id)
      .filter((id): id is string => !!id && operationalIds.has(id) && !onRentIds.has(id)),
  );
  const isOut = (id: string) => onRentIds.has(id) || lateIds.has(id);
  const maintenance = operational.filter((v) => v.status === 'maintenance' && !isOut(v.id)).length;
  const total = operational.length;
  const onRent = onRentIds.size;
  const late = lateIds.size;
  const out = onRent + late;
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
  return {
    total,
    onRent,
    late,
    out,
    maintenance,
    available: Math.max(0, total - out - maintenance),
    onRentPct: pct(onRent),
    outPct: pct(out),
  };
};
