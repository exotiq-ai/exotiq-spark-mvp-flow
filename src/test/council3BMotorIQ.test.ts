import { describe, expect, it } from 'vitest';
import { buildPaceInsights } from '@/lib/motoriq/insights';
import { bookedAheadCell, groupEventQuotes } from '@/lib/motoriqPricingView';
import type { CohortPace } from '@/lib/motoriq/types';

// Council round 2 (MotorIQ): the Overview said "0% booked" four times and offered "Review rates" beside
// "Rate changes suggested: 0"; "Booked ahead: n/a" sat over a hint about another period; Dynamic Pricing
// repeated one event strip on 50 rows.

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

describe('pace insights: one statement of "nothing booked", and no dead-end button', () => {
  it('does not repeat 0% as a metric when the headline already says nothing is booked', () => {
    const [one] = buildPaceInsights([cohort('exotic', 0, 0.29)]);
    expect(one.metrics).toEqual([{ label: 'Usually by now', value: '29%' }]);
    const [many] = buildPaceInsights([cohort('exotic', 0, 0.29), cohort('suv', 0, 0.18)]);
    expect(many.metrics[0]).toEqual({ label: 'Exotics, Miami', value: 'usually 29% by now' });
    expect(JSON.stringify(many.metrics)).not.toMatch(/0% now/);
  });

  it('offers "Review rates" only when a rate change is suggested', () => {
    const cohorts = [cohort('exotic', 0, 0.29), cohort('suv', 0.2, 0.4)];
    const without = buildPaceInsights(cohorts, { rateChangeSuggested: false });
    expect(without.flatMap((i) => i.actions)).toEqual([]);
    const withChange = buildPaceInsights(cohorts, { rateChangeSuggested: true });
    expect(withChange.every((i) => i.actions.length === 1 && i.actions[0].kind === 'open-pricing')).toBe(true);
  });
});

describe('Overview: booked ahead, next 30 days', () => {
  const money = (n: number) => `$${n.toLocaleString('en-US')}`;

  it('shows $0, not "n/a", when no days are booked ahead', () => {
    expect(bookedAheadCell({ next: null, last: 701489 }, money)).toEqual({
      value: '$0',
      hint: 'vs $701,489 earned in the last 30 days',
    });
  });

  it('compares with the last 30 days in the same words', () => {
    expect(bookedAheadCell({ next: 12000, last: 9000 }, money)).toEqual({
      value: '$12,000',
      hint: 'vs $9,000 earned in the last 30 days',
    });
  });

  it('says so when the last 30 days had no booked days', () => {
    expect(bookedAheadCell({ next: 12000, last: null }, money).hint).toBe('nothing earned in the last 30 days');
    expect(bookedAheadCell({ next: null, last: null }, money)).toEqual({
      value: '$0',
      hint: 'nothing earned in the last 30 days',
    });
  });
});

describe('Dynamic Pricing: event quotes grouped under their event', () => {
  const quote = (names: string[], from: string, to: string, premiumPct = 18) => ({ names, from, to, premiumPct });
  const row = (id: string, quotes: ReturnType<typeof quote>[]) => ({ id, eventRates: quotes });
  const group = (rows: ReturnType<typeof row>[]) => groupEventQuotes(rows, (r) => r.eventRates);

  it('puts cars quoted for the same event and dates under one header, in date order', () => {
    const groups = group([
      row('c', [quote(['Boat Show'], '2026-12-10', '2026-12-12', 10)]),
      row('a', [quote(['Art Week'], '2026-12-02', '2026-12-08')]),
      row('b', [quote(['Art Week'], '2026-12-02', '2026-12-08')]),
      row('d', []),
    ]);
    expect(groups.map((g) => [g.key, g.items.map((i) => i.row.id)])).toEqual([
      ['Art Week|2026-12-02|2026-12-08', ['a', 'b']],
      ['Boat Show|2026-12-10|2026-12-12', ['c']],
    ]);
    expect(groups[0]).toMatchObject({ eventName: 'Art Week', from: '2026-12-02', to: '2026-12-08', premiumLabel: '+18%' });
  });

  it('lists a car under every event it is quoted for, with that event\'s quote', () => {
    const groups = group([
      row('z', [quote(['Boat Show'], '2026-12-10', '2026-12-12', 10), quote(['Art Week'], '2026-12-02', '2026-12-08')]),
      row('y', [quote(['Art Week'], '2026-12-02', '2026-12-08', 22)]),
    ]);
    expect(groups.map((g) => g.eventName)).toEqual(['Art Week', 'Boat Show']);
    expect(groups[0].items.map((i) => [i.row.id, i.quote.premiumPct])).toEqual([['z', 18], ['y', 22]]);
    // Premiums differ inside the group, so the header gives the range.
    expect(groups[0].premiumLabel).toBe('+18% to +22%');
  });

  it('names an event with two sources by both', () => {
    const [g] = group([row('a', [quote(['Art Week', 'Design Fair', 'Third'], '2026-12-02', '2026-12-08')])]);
    expect(g.eventName).toBe('Art Week, Design Fair');
  });
});
