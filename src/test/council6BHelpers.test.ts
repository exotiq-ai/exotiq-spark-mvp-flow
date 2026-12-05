import { describe, expect, it } from 'vitest';
import { MAX_UPLIFT, buildHeadline, isCappedPct, pctRange, upliftText, type ImpactEvent } from '@/lib/eventImpact';
import { expiryBadge, identityStatusBadge } from '@/lib/statusLabels';
import { owedOfTotalLine } from '@/lib/vaultPayments';
import { pricingFilterOptions } from '@/lib/motoriqPricingView';

// Council round 6, area B: the pure rules behind the round-5 findings.

describe('a capped uplift is printed as the cap, never a range above it (opus-B R5-1)', () => {
  const cap = Math.round(MAX_UPLIFT * 100);

  it('the model can never produce more than the cap, so the figure is "up to +35%"', () => {
    expect(cap).toBe(35);
    expect(isCappedPct(35)).toBe(true);
    expect(isCappedPct(34)).toBe(false);
    expect(pctRange(35)).toBe('35%');
    expect(pctRange(37)).toBe('35%');
    expect(upliftText(35)).toBe('up to +35%');
    // Below the cap the 5-point range stays, and its top never passes the cap.
    expect(upliftText(32)).toBe('+30–35%');
    expect(upliftText(17)).toBe('+15–20%');
    expect(upliftText(4)).toBe('+3–5%');
  });

  it('no range in the app reads "35–40%" any more', () => {
    for (let p = 0; p <= 60; p++) expect(pctRange(p)).not.toMatch(/40%/);
  });

  it('the headline says "up to +35%", not "roughly +35–40%"', () => {
    const all = { exotic: 1.35, sports: 1.35, luxury: 1.35, suv: 1.35 };
    const event = { id: 'e', name: 'Art Week', date: '2026-12-05', category: 'arts', attendance: 0, impactScore: 81 } as ImpactEvent;
    expect(buildHeadline(all, [event], null).text).toBe('Events can support up to +35% for every car group.');
    const mixed = { exotic: 1.35, sports: 1.22, luxury: 1.1, suv: 1.05 };
    expect(buildHeadline(mixed, [event], null).text).toBe(
      'Events can support up to +35% for exotics and +20–25% for sports cars.',
    );
    const lower = { exotic: 1.17, sports: 1.05, luxury: 1.05, suv: 1.05 };
    expect(buildHeadline(lower, [event], null).text).toMatch(/^Events can support roughly \+15–20% for exotics/);
  });
});

describe('Verification badges are the house variants (fable-B R5-5)', () => {
  it('every identity state maps to success / warning / destructive / neutral, with a sentence-case label', () => {
    expect(identityStatusBadge('verified', '2026-07-28')).toEqual({ label: 'ID verified · Jul 28, 2026', variant: 'success' });
    expect(identityStatusBadge('verified', null)).toEqual({ label: 'ID verified', variant: 'success' });
    expect(identityStatusBadge('created')).toEqual({ label: 'Link sent', variant: 'neutral' });
    expect(identityStatusBadge('processing')).toEqual({ label: 'Processing', variant: 'neutral' });
    expect(identityStatusBadge('requires_input')).toEqual({ label: 'Action needed', variant: 'warning' });
    expect(identityStatusBadge('manual_review')).toEqual({ label: 'Needs review', variant: 'destructive' });
    expect(identityStatusBadge('some_new_state')).toEqual({ label: 'Some new state', variant: 'neutral' });
    expect(identityStatusBadge(null)).toBeNull();
  });

  it('an expiry is "Expired", "n days left" or "Valid", never a filled or grey badge', () => {
    const now = new Date(2026, 11, 2, 15, 0);
    expect(expiryBadge('2026-12-01', now)).toEqual({ label: 'Expired', variant: 'destructive' });
    expect(expiryBadge('2026-12-03', now)).toEqual({ label: '1 day left', variant: 'warning' });
    expect(expiryBadge('2026-12-14', now)).toEqual({ label: '12 days left', variant: 'warning' });
    expect(expiryBadge('2027-06-01', now)).toEqual({ label: 'Valid', variant: 'success' });
    expect(expiryBadge(null, now)).toBeNull();
  });
});

describe('Awaiting payment says the total only when it differs (opus-B R5-8)', () => {
  const money = (n: number) => `$${n.toLocaleString('en-US')}`;
  it('"Nothing paid yet" instead of "$112,020 of $112,020"', () => {
    expect(owedOfTotalLine(112020, 112020, money)).toBe('Nothing paid yet');
    expect(owedOfTotalLine(2000, 5000, money)).toBe('of $5,000');
  });
});

describe('Dynamic pricing offers only filters that carry information (opus-B R5-4)', () => {
  it('hides a zero filter and a "Keep as is" that equals "All cars"', () => {
    const opts = pricingFilterOptions({ all: 52, changes: 0, quotes: 50, holds: 52 });
    expect(opts.map((o) => `${o.label} ${o.count}`)).toEqual(['All cars 52', 'Event quotes 50']);
  });

  it('keeps every filter that narrows the list', () => {
    const opts = pricingFilterOptions({ all: 10, changes: 3, quotes: 4, holds: 7 });
    expect(opts.map((o) => o.value)).toEqual(['all', 'changes', 'quotes', 'holds']);
  });

  it('never hides the filter that is on', () => {
    const opts = pricingFilterOptions({ all: 5, changes: 0, quotes: 0, holds: 5 }, 'holds');
    expect(opts.map((o) => o.value)).toEqual(['all', 'holds']);
  });
});
