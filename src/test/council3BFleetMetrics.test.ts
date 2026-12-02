import { describe, expect, it } from 'vitest';
import {
  fleetStatusCounts,
  lateReturnsAt,
  neverPickedUpAt,
  onRentBookingsAt,
  pickupsAwaitingCheckoutAt,
} from '@/lib/fleetMetrics';

// Council round 2 (Pulse): "Vehicles out 0 of 54" sat beside "Late returns 465" on a 54-car fleet.
// A late return is a car that actually went out (the booking was checked out, status `active`) and is past
// its return time. A `confirmed` booking whose dates have passed without a check-out never started: it is
// paperwork to close, not a car to chase, and it gets its own bucket.

const now = new Date('2026-12-02T15:00:00Z');
const booking = (id: string, vehicle: string, status: string, start: string, end: string) => ({
  id,
  vehicle_id: vehicle,
  status,
  start_date: start,
  end_date: end,
});

const bookings = [
  booking('late-active-1h', 'v1', 'active', '2026-12-01T10:00:00Z', '2026-12-02T14:00:00Z'),
  booking('late-active-2d', 'v2', 'active', '2026-11-25T10:00:00Z', '2026-11-30T10:00:00Z'),
  booking('stale-confirmed-old', 'v3', 'confirmed', '2026-06-01T10:00:00Z', '2026-06-05T10:00:00Z'),
  booking('stale-confirmed-recent', 'v3', 'confirmed', '2026-11-20T10:00:00Z', '2026-11-22T10:00:00Z'),
  booking('out-active', 'v4', 'active', '2026-12-01T10:00:00Z', '2026-12-04T10:00:00Z'),
  booking('pickup-due-today', 'v5', 'confirmed', '2026-12-02T09:00:00Z', '2026-12-05T09:00:00Z'),
  booking('future', 'v6', 'confirmed', '2026-12-10T09:00:00Z', '2026-12-12T09:00:00Z'),
  booking('done', 'v7', 'completed', '2026-11-01T09:00:00Z', '2026-11-03T09:00:00Z'),
  booking('cancelled', 'v8', 'cancelled', '2026-11-01T09:00:00Z', '2026-11-03T09:00:00Z'),
  booking('quote', 'v9', 'pending', '2026-11-01T09:00:00Z', '2026-11-03T09:00:00Z'),
];

describe('late returns are rentals that actually started', () => {
  it('counts only checked-out (active) bookings past their end, newest first', () => {
    expect(lateReturnsAt(bookings, now).map((b) => b.id)).toEqual(['late-active-1h', 'late-active-2d']);
  });

  it('puts confirmed bookings whose dates passed without a check-out in their own bucket, newest first', () => {
    expect(neverPickedUpAt(bookings, now).map((b) => b.id)).toEqual([
      'stale-confirmed-recent',
      'stale-confirmed-old',
    ]);
  });

  it('never puts one booking in two of: out now, late return, never picked up, awaiting check-out', () => {
    const buckets = [
      onRentBookingsAt(bookings, now),
      lateReturnsAt(bookings, now),
      neverPickedUpAt(bookings, now),
    ].map((list) => list.map((b) => b.id));
    const all = buckets.flat();
    expect(new Set(all).size).toBe(all.length);

    const awaiting = pickupsAwaitingCheckoutAt(bookings, now).map((b) => b.id);
    expect(awaiting).toEqual(['pickup-due-today']);
    expect(awaiting.some((id) => buckets[1].includes(id) || buckets[2].includes(id))).toBe(false);
  });

  it('leaves closed, cancelled, quoted and future bookings out of both buckets', () => {
    const flagged = new Set([...lateReturnsAt(bookings, now), ...neverPickedUpAt(bookings, now)].map((b) => b.id));
    for (const id of ['future', 'done', 'cancelled', 'quote', 'out-active', 'pickup-due-today']) {
      expect(flagged.has(id)).toBe(false);
    }
  });

  it('the reported screen: hundreds of stale confirmed bookings are zero late returns and zero cars out', () => {
    const stale = Array.from({ length: 465 }, (_, i) =>
      booking(`stale-${i}`, `v${i % 54}`, 'confirmed', '2026-03-01T10:00:00Z', '2026-03-04T10:00:00Z'),
    );
    const vehicles = Array.from({ length: 54 }, (_, i) => ({ id: `v${i}`, status: 'available' }));
    expect(fleetStatusCounts(vehicles, stale, now).onRent).toBe(0);
    expect(lateReturnsAt(stale, now)).toHaveLength(0);
    expect(neverPickedUpAt(stale, now)).toHaveLength(465);
  });
});
