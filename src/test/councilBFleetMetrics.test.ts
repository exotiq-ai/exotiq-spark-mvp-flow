import { describe, expect, it } from 'vitest';
import {
  fleetStatusCounts,
  lateReturnsAt,
  neverPickedUpAt,
  onRentBookingsAt,
  onRentVehicleIdsAt,
  pickupProgressOnDay,
  pickupsAwaitingCheckoutAt,
  returnProgressOnDay,
} from '@/lib/fleetMetrics';

// Council round 1 (Pulse): one tab said "Vehicles Out 0 of 54", then "Vehicles Out 3" (three cars "2d late"),
// with a donut using a third rule; the Attention tab counted the same stale bookings as late returns AND pending
// pickups. These helpers are the one definition every Pulse and FleetCopilot count now reads.

const now = new Date('2026-12-02T15:00:00Z');
const booking = (id: string, vehicle: string, status: string, start: string, end: string) => ({
  id,
  vehicle_id: vehicle,
  status,
  start_date: start,
  end_date: end,
});

const bookings = [
  booking('out-active', 'v1', 'active', '2026-12-01T10:00:00Z', '2026-12-04T10:00:00Z'),
  booking('out-confirmed', 'v2', 'confirmed', '2026-11-30T10:00:00Z', '2026-12-03T10:00:00Z'),
  booking('late-2d', 'v3', 'active', '2026-11-25T10:00:00Z', '2026-11-30T10:00:00Z'),
  booking('late-stale', 'v4', 'confirmed', '2026-06-01T10:00:00Z', '2026-06-05T10:00:00Z'),
  booking('late-1h', 'v5', 'active', '2026-12-01T10:00:00Z', '2026-12-02T14:00:00Z'),
  booking('pickup-due', 'v6', 'confirmed', '2026-12-02T09:00:00Z', '2026-12-05T09:00:00Z'),
  booking('pickup-later', 'v7', 'confirmed', '2026-12-02T18:00:00Z', '2026-12-05T09:00:00Z'),
  booking('pickup-done', 'v8', 'active', '2026-12-02T08:00:00Z', '2026-12-06T09:00:00Z'),
  booking('returned', 'v9', 'completed', '2026-11-28T10:00:00Z', '2026-12-02T12:00:00Z'),
  booking('return-due', 'v10', 'active', '2026-11-28T10:00:00Z', '2026-12-02T20:00:00Z'),
  booking('cancelled', 'v11', 'cancelled', '2026-12-01T10:00:00Z', '2026-12-04T10:00:00Z'),
  booking('quote', 'v12', 'pending', '2026-12-01T10:00:00Z', '2026-12-04T10:00:00Z'),
];

describe('fleet metrics: out now, late returns, pickups', () => {
  it('lists the bookings behind the "vehicles out" count', () => {
    const out = onRentBookingsAt(bookings, now).map((b) => b.id);
    expect(out).toEqual(['out-active', 'out-confirmed', 'pickup-due', 'pickup-done', 'return-due']);
    expect(onRentVehicleIdsAt(bookings, now).size).toBe(out.length);
  });

  it('keeps late returns apart from vehicles out, with no cut-off, newest first', () => {
    const late = lateReturnsAt(bookings, now).map((b) => b.id);
    // Round 2: `late-stale` is confirmed and was never checked out, so it is "never picked up", not late.
    expect(late).toEqual(['late-1h', 'late-2d']);
    expect(neverPickedUpAt(bookings, now).map((b) => b.id)).toEqual(['late-stale']);
    const out = new Set(onRentBookingsAt(bookings, now).map((b) => b.id));
    expect(late.some((id) => out.has(id))).toBe(false);
  });

  it('never counts one booking as both a late return and a pending pickup', () => {
    const awaiting = pickupsAwaitingCheckoutAt(bookings, now).map((b) => b.id);
    expect(awaiting).toEqual(['pickup-due']);
    const late = new Set(lateReturnsAt(bookings, now).map((b) => b.id));
    expect(awaiting.some((id) => late.has(id))).toBe(false);
  });

  it('splits today\'s pickups and returns into done and to go', () => {
    expect(pickupProgressOnDay(bookings, now)).toEqual({ total: 3, pickedUp: 1, toGo: 2 });
    expect(returnProgressOnDay(bookings, now)).toEqual({ total: 3, completed: 1, toGo: 2 });
  });
});

describe('fleet metrics: one fleet split for the tile, the donut and FleetCopilot', () => {
  const vehicles = [
    { id: 'v1', status: 'rented' },
    { id: 'v2', status: 'available' },
    { id: 'v3', status: 'available' },
    { id: 'v6', status: 'maintenance' }, // on rent wins over a maintenance flag
    { id: 'v20', status: 'maintenance' },
    { id: 'v21', status: 'available' },
    { id: 'v8', status: 'retired' }, // retired vehicles are not part of the operational fleet
  ];

  it('always sums to the operational fleet', () => {
    const c = fleetStatusCounts(vehicles, bookings, now);
    // v3 is checked out and past its return: off the lot, so out (round 3), not available.
    expect(c).toEqual({ total: 6, onRent: 3, late: 1, out: 4, maintenance: 1, available: 1, onRentPct: 50, outPct: 67 });
    expect(c.onRent + c.late + c.maintenance + c.available).toBe(c.total);
  });

  it('is all zeros for an empty fleet', () => {
    expect(fleetStatusCounts([], bookings, now)).toEqual({ total: 0, onRent: 0, late: 0, out: 0, maintenance: 0, available: 0, onRentPct: 0, outPct: 0 });
  });

  it('shows the screenshot case: nothing on rent, late returns only', () => {
    const lateOnly = bookings.filter((b) => b.id.startsWith('late'));
    const c = fleetStatusCounts(vehicles, lateOnly, now);
    expect(c.onRent).toBe(0);
    expect(lateReturnsAt(lateOnly, now)).toHaveLength(2);
    expect(neverPickedUpAt(lateOnly, now)).toHaveLength(1);
  });
});
