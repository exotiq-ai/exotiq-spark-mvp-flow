import { describe, expect, it } from 'vitest';
import {
  NOTABLE_IMPACT_SCORE,
  agreeOnAttendance,
  buildHeadline,
  formatAttendance,
  isNotableEventDay,
  segmentRangesDiffer,
  type ImpactEvent,
} from '@/lib/eventImpact';
import { buildSummary } from '@/lib/motoriq/insights';
import { groupEventQuotes } from '@/lib/motoriqPricingView';
import { filterPaymentHistory, paymentHistoryFilterFromUrl } from '@/lib/vaultPayments';
import type { FleetFacts } from '@/lib/motoriq/types';

// Council round 5, area B: the pure rules behind the round-4 findings.

describe('one crowd figure per event across MotorIQ tabs (opus-B R4-1)', () => {
  it('one wording: "180K expected", or "up to" for a venue capacity', () => {
    expect(formatAttendance({ attendance: 180_000 })).toBe('180K expected');
    expect(formatAttendance({ attendance: 9_600, attendanceBasis: 'capacity' })).toBe('up to 9.6K');
    expect(formatAttendance({ attendance: 0 })).toBe('');
  });

  it('the first figure seen for an event is the one every later fetch shows', () => {
    const seen = new Map();
    const calendar = agreeOnAttendance([{ name: 'Big [b]Tour[/b]', date: '2026-12-05', attendance: 200_000 }], seen);
    expect(calendar[0].attendance).toBe(200_000);
    // The forecast window estimated the same event (same clean name, same first day) differently.
    const forecast = agreeOnAttendance(
      [
        { name: 'Big Tour', date: '2026-12-05T00:00:00', attendance: 180_000 },
        { name: 'Other Show', date: '2026-12-06', attendance: 59_000 },
      ],
      seen,
    );
    expect(forecast.map((e) => e.attendance)).toEqual([200_000, 59_000]);
    expect(formatAttendance(forecast[0])).toBe(formatAttendance(calendar[0]));
  });
});

describe('the calendar marks only notable event days in orange (fable-B R4-7)', () => {
  it('needs an event lifting demand by about 15% or more', () => {
    // impactScore = strongest class multiplier × 60: 60 is no effect, 81 is the +35% cap.
    expect(isNotableEventDay([{ impactScore: 81 }])).toBe(true);
    expect(isNotableEventDay([{ impactScore: NOTABLE_IMPACT_SCORE }])).toBe(true);
    expect(isNotableEventDay([{ impactScore: 66 }, { impactScore: 60 }])).toBe(false);
    expect(isNotableEventDay([{ impactScore: 66 }, { impactScore: 75 }])).toBe(true);
    expect(isNotableEventDay([])).toBe(false);
  });
});

describe('the forecast headline says the range once (opus-B R4-8)', () => {
  const event = { id: 'e', name: 'E', date: '2026-12-02', category: 'x', attendance: 1, impactScore: 80 } as ImpactEvent;

  it('"for every car group" when all four share one range, and the four figures are not drawn', () => {
    const same = { exotic: 1.37, sports: 1.36, luxury: 1.35, suv: 1.38 };
    expect(segmentRangesDiffer(same)).toBe(false);
    const { text } = buildHeadline(same, [event], null);
    // Round 6: at the cap it is "up to +35%" (opus-B R5-1), still said once.
    expect(text).toBe('Events can support up to +35% for every car group.');
    expect(text.match(/35%/g)).toHaveLength(1);
  });

  it('names the two groups once when they share the top range', () => {
    const top2 = { exotic: 1.36, sports: 1.37, luxury: 1.1, suv: 1.05 };
    expect(segmentRangesDiffer(top2)).toBe(true);
    expect(buildHeadline(top2, [event], null).text).toBe('Events can support up to +35% for sports cars and exotics.');
  });

  it('keeps two ranges when they differ', () => {
    expect(buildHeadline({ exotic: 1.36, sports: 1.2, luxury: 1.1, suv: 1.05 }, [event], null).text).toBe(
      'Events can support up to +35% for exotics and +20–25% for sports cars.',
    );
  });
});

describe('MotorIQ says which cars it leaves out (fable-B R4-4)', () => {
  const facts = (inMaintenance: number) =>
    ({
      vehicles: [
        ...Array.from({ length: 3 }, (_, i) => ({ id: `a${i}`, outOfService: false })),
        ...Array.from({ length: inMaintenance }, (_, i) => ({ id: `m${i}`, outOfService: true })),
      ],
      fleet: { vehicles: 3, forward7: { share: 0.5 }, trailing30: { share: 0.4 } },
    }) as unknown as FleetFacts;

  it('"3 cars across all locations (2 in maintenance are left out)"', () => {
    expect(buildSummary(facts(2), [], 'all locations')).toMatch(/^3 cars across all locations \(2 in maintenance are left out\)\./);
    expect(buildSummary(facts(1), [], 'all locations')).toMatch(/\(1 in maintenance is left out\)/);
    expect(buildSummary(facts(0), [], 'all locations')).toMatch(/^3 cars across all locations\. /);
  });
});

describe('ranges in the house form (fable-B M11)', () => {
  it('a group premium reads "+17–18%", not "+17% to +18%"', () => {
    const quote = (premiumPct: number) => ({ from: '2026-12-01', to: '2026-12-08', premiumPct, names: ['Art Week'] });
    const [group] = groupEventQuotes([{ q: quote(17) }, { q: quote(18) }], (row) => [row.q]);
    expect(group.premiumLabel).toBe('+17–18%');
  });
});

describe('Pulse "Unpaid payment requests" lands on those requests in Vault (opus-B M2)', () => {
  const rows = [
    { id: 'a', payment_status: 'pending', payment_type: 'rental' },
    { id: 'b', payment_status: 'overdue', payment_type: 'rental' },
    { id: 'c', payment_status: 'completed', payment_type: 'rental' },
    { id: 'd', payment_status: 'pending', payment_type: 'fee' },
  ];

  it('reads ?filter=requests and keeps only unpaid requests that are not Exotiq charges', () => {
    expect(paymentHistoryFilterFromUrl('requests')).toBe('requests');
    expect(paymentHistoryFilterFromUrl('nonsense')).toBe('all');
    expect(paymentHistoryFilterFromUrl(null)).toBe('all');
    expect(filterPaymentHistory(rows, 'requests').map((r) => r.id)).toEqual(['a', 'b']);
    expect(filterPaymentHistory(rows, 'pending').map((r) => r.id)).toEqual(['a', 'd']);
    expect(filterPaymentHistory(rows, 'all')).toHaveLength(4);
  });
});
