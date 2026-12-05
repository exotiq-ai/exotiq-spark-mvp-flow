import { describe, expect, it } from 'vitest';
import { buildPaceInsights } from '@/lib/motoriq/insights';
import { defaultPricingFilter, PRICING_PAGE_SIZE, pricingRowsShown } from '@/lib/motoriqPricingView';
import type { CohortPace } from '@/lib/motoriq/types';

// Council round 1 (MotorIQ): the Overview showed five near-identical cards, each "filling 100% slower than
// usual" (an awkward way to say nothing is booked), and Dynamic Pricing opened on all 52 cars with 0 rate changes.

const cohort = (segment: CohortPace['segment'], forward: number, historical: number, n = 45, vehicles = 6): CohortPace => ({
  key: `${segment}|miami`,
  segment,
  market: 'miami',
  vehicles,
  forwardShare: forward,
  historicalShare: historical,
  pace: historical > 0 ? forward / historical : null,
  provenance: { source: 'your bookings, last 60 days', n, asOf: '2026-12-02' },
});

describe('MotorIQ pace insights', () => {
  it('says "nothing is booked", never "100% slower", when the next 7 days are empty', () => {
    const [one] = buildPaceInsights([cohort('exotic', 0, 0.29)]);
    expect(one.headline).toBe('Nothing is booked yet for your exotics in Miami in the next 7 days');
    expect(one.headline).not.toMatch(/100%/);
    expect(one.body).toMatch(/normally 29% booked/);
    expect(one.speakable).not.toMatch(/100 percent/);
    // Round 2: the headline says nothing is booked, so "Booked now 0%" is not repeated as a metric.
    expect(one.metrics).toEqual([{ label: 'Usually by now', value: '29%' }]);
  });

  it('folds several empty groups into one card with one row per group', () => {
    const out = buildPaceInsights([
      cohort('exotic', 0, 0.29),
      cohort('luxury', 0, 0.22, 30),
      cohort('sports', 0, 0.31),
      cohort('suv', 0, 0.18),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('pace-nothing-booked');
    expect(out[0].kind).toBe('pace');
    expect(out[0].headline).toBe('Nothing is booked for the next 7 days in 4 groups of cars');
    expect(out[0].metrics).toHaveLength(4);
    expect(out[0].metrics[0]).toEqual({ label: 'Exotics, Miami', value: 'usually 29% by now' });
    expect(out[0].actions).toHaveLength(1);
    expect(out[0].confidence).toBe('medium');
    expect(out[0].provenance).toEqual([{ source: 'your bookings, last 60 days', n: 165, asOf: '2026-12-02' }]);
  });

  it('keeps the faster / slower wording when something is booked', () => {
    const out = buildPaceInsights([cohort('exotic', 0.75, 0.5), cohort('suv', 0.2, 0.4)]);
    expect(out.map((i) => i.headline)).toEqual([
      'Your exotics in Miami are filling 50% faster than usual',
      'Your SUVs in Miami are filling 50% slower than usual',
    ]);
  });

  it('still skips thin history, small groups and small differences', () => {
    expect(buildPaceInsights([cohort('exotic', 0, 0.29, 10)])).toEqual([]);
    expect(buildPaceInsights([cohort('exotic', 0, 0.29, 45, 2)])).toEqual([]);
    expect(buildPaceInsights([cohort('exotic', 0.45, 0.5)])).toEqual([]);
  });
});

describe('Dynamic Pricing: default view', () => {
  it('opens on the first view that has something in it', () => {
    expect(defaultPricingFilter({ changes: 3, quotes: 50 })).toBe('changes');
    expect(defaultPricingFilter({ changes: 0, quotes: 50 })).toBe('quotes');
    expect(defaultPricingFilter({ changes: 0, quotes: 0 })).toBe('all');
  });

  it('shows 10 rows until "Show all"', () => {
    const rows = Array.from({ length: 52 }, (_, i) => i);
    expect(pricingRowsShown(rows, false)).toHaveLength(PRICING_PAGE_SIZE);
    expect(pricingRowsShown(rows, true)).toHaveLength(52);
    expect(pricingRowsShown(rows.slice(0, 4), false)).toHaveLength(4);
  });
});
