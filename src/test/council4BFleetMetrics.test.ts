import { describe, expect, it } from 'vitest';
import { fleetStatusCounts, lateReturnsAt } from '@/lib/fleetMetrics';

// Council round 3, area B (M1): a car checked out and seven days past its return was counted as
// "Available" and "Vehicles out" said 0. A late car is off the lot, so it is out.

const now = new Date('2026-12-02T15:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
const booking = (id: string, vehicle_id: string, status: string, start: number, end: number) => ({
  id,
  vehicle_id,
  status,
  start_date: at(start),
  end_date: at(end),
});

describe('fleet status: a late return is out, never available', () => {
  const vehicles = Array.from({ length: 5 }, (_, i) => ({ id: `v${i}`, status: i === 4 ? 'maintenance' : 'available' }));

  it('counts an active booking past its end as out and late, not available', () => {
    const bookings = [booking('late', 'v0', 'active', -10, -7)];
    const c = fleetStatusCounts(vehicles, bookings, now);
    expect(c).toEqual({ total: 5, onRent: 0, late: 1, out: 1, maintenance: 1, available: 3, onRentPct: 0, outPct: 20 });
    expect(c.onRent + c.late + c.maintenance + c.available).toBe(c.total);
  });

  it('a confirmed booking that was never picked up is not out', () => {
    const c = fleetStatusCounts(vehicles, [booking('stale', 'v0', 'confirmed', -10, -7)], now);
    expect(c.out).toBe(0);
    expect(c.available).toBe(4);
  });

  it('a car both late on one booking and on rent on another counts once, as on rent', () => {
    const bookings = [booking('late', 'v1', 'active', -10, -7), booking('now', 'v1', 'active', -1, 2)];
    const c = fleetStatusCounts(vehicles, bookings, now);
    expect(c).toMatchObject({ onRent: 1, late: 0, out: 1, available: 3 });
    expect(lateReturnsAt(bookings, now)).toHaveLength(1);
  });

  it('a late car flagged for maintenance is out, not in maintenance', () => {
    const c = fleetStatusCounts(vehicles, [booking('late', 'v4', 'active', -10, -1)], now);
    expect(c).toMatchObject({ late: 1, maintenance: 0, available: 4 });
  });

  it('two late bookings on one car count one car', () => {
    const c = fleetStatusCounts(vehicles, [booking('a', 'v2', 'active', -10, -7), booking('b', 'v2', 'active', -6, -3)], now);
    expect(c.late).toBe(1);
  });
});
