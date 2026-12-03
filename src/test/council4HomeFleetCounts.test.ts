import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fleetStatusCounts } from '@/lib/fleetMetrics';
import { briefFleetFacts, fleetBriefIssues } from '@/hooks/useDailyBrief';
import { briefIssueTier } from '@/lib/dashboardHome';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: null } }) }, from: () => ({ insert: async () => ({}) }) },
}));

// Council round 4: the dashboard Home counted a late car as free and called a confirmed booking that was
// never picked up a "return overdue". Home now reads the same split as Pulse (src/lib/fleetMetrics.ts).

const now = new Date('2026-12-02T15:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
const booking = (id: string, vehicle_id: string, status: string, start: number, end: number) => ({
  id,
  vehicle_id,
  status,
  start_date: at(start),
  end_date: at(end),
  customer_name: `Customer ${id}`,
  vehicle_name: `Car ${vehicle_id}`,
});
const vehicles = [
  ...Array.from({ length: 8 }, (_, i) => ({ id: `v${i}`, status: i === 7 ? 'maintenance' : 'available' })),
  { id: 'gone', status: 'retired' },
];
const label = (b: { vehicle_id?: string | null }) => `Car ${b.vehicle_id}`;

describe('Home fleet figures use the Pulse definitions', () => {
  it('a late active booking counts as out and as an overdue return', () => {
    const bookings = [booking('late', 'v0', 'active', -10, -2)];
    const facts = briefFleetFacts(vehicles, bookings, now);
    expect(facts.counts.out).toBe(1);
    expect(facts.counts.available).toBe(6);
    expect(facts.lateReturns.map((b) => b.id)).toEqual(['late']);
    expect(facts.neverPickedUp).toHaveLength(0);

    const issues = fleetBriefIssues(facts.lateReturns, facts.neverPickedUp, label);
    expect(issues.map((i) => i.id)).toEqual(['overdue-returns']);
    expect(issues[0].title).toBe('1 return overdue');
    expect(briefIssueTier(issues[0])).toBe('critical');
  });

  it('a confirmed past booking is neither out nor overdue, but never picked up', () => {
    const bookings = [booking('stale', 'v1', 'confirmed', -10, -2), booking('stale2', 'v2', 'confirmed', -5, -1)];
    const facts = briefFleetFacts(vehicles, bookings, now);
    expect(facts.counts.out).toBe(0);
    expect(facts.utilization).toBe(0);
    expect(facts.lateReturns).toHaveLength(0);
    expect(facts.neverPickedUp).toHaveLength(2);

    const issues = fleetBriefIssues(facts.lateReturns, facts.neverPickedUp, label);
    expect(issues.map((i) => i.id)).toEqual(['never-picked-up']);
    expect(issues[0].title).toBe('2 bookings never picked up');
    // Round 5: several open Bookings filtered to them (the "Needs closing" list).
    expect(issues[0].module).toBe('bookings?view=never-picked-up');
    expect(issues[0].meta?.bookingId).toBe('stale2');
    expect(briefIssueTier(issues[0])).toBe('headsup');
    expect(fleetBriefIssues([], [bookings[0]], label)[0].title).toBe('1 booking never picked up');
  });

  it('Home and fleetStatusCounts agree, and utilization is cars out over the operational fleet', () => {
    const bookings = [
      booking('rent', 'v0', 'active', -1, 2),
      booking('rent2', 'v1', 'confirmed', -1, 3),
      booking('late', 'v2', 'active', -6, -1),
      booking('stale', 'v3', 'confirmed', -6, -1),
      booking('late-maint', 'v7', 'active', -6, -1),
    ];
    const facts = briefFleetFacts(vehicles, bookings, now);
    const pulse = fleetStatusCounts(vehicles, bookings, now);
    expect(facts.counts).toEqual(pulse);
    expect(pulse).toMatchObject({ total: 8, onRent: 2, late: 2, out: 4, maintenance: 0, available: 4 });
    expect(facts.utilization).toBe(50);
  });

  it('the Home widgets read the shared split, not on-rent alone', () => {
    const strip = readFileSync('src/components/dashboard/PulseStrip.tsx', 'utf8');
    expect(strip).toContain('fleetStatusCounts');
    expect(strip).not.toContain('onRentVehicleIdsAt');
    const rail = readFileSync('src/components/dashboard/widgets/HeroKpiRail.tsx', 'utf8');
    expect(rail).toContain('fleetStatusCounts');
    expect(rail).not.toContain('onRentVehicleIdsAt');
  });
});
