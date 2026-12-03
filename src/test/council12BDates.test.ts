import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { endOfMonth, subMonths, startOfMonth } from 'date-fns';
import { localDay, localDayOf, localDayStartIso, wholeDayRange } from '@/lib/marginDates';

// Council round 11 → 12, area B (Margin): sonnet-B R11-1 (a custom range's last day) and R11-2 (periods cut on the
// UTC day). The suite runs in UTC (vitest.config.ts); these tests move the clock to a US time zone west of UTC,
// where the UTC day is already tomorrow in the evening.

const UTC = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Phoenix'; });
afterAll(() => { process.env.TZ = UTC; });

describe('localDay: a calendar day from the local parts of a Date (sonnet-B R11-2)', () => {
  it('runs in a zone west of UTC (guard: the test would prove nothing in UTC)', () => {
    expect(new Date(2026, 10, 30, 23, 30).getTimezoneOffset()).toBe(420);
  });

  it('23:30 local on Nov 30 is Nov 30, where the UTC cut said Dec 1', () => {
    const lateEvening = new Date(2026, 10, 30, 23, 30);
    expect(lateEvening.toISOString().slice(0, 10)).toBe('2026-12-01');
    expect(localDay(lateEvening)).toBe('2026-11-30');
  });

  it('"Last month" ends on the last day of last month, not on the 1st of this month', () => {
    const now = new Date(2026, 11, 2, 18, 0);
    const lm = subMonths(now, 1);
    expect(localDay(startOfMonth(lm))).toBe('2026-11-01');
    expect(localDay(endOfMonth(lm))).toBe('2026-11-30');
  });

  it('a stored timestamp in the evening is that local day; nothing stays empty', () => {
    expect(localDayOf('2026-12-01T03:00:00Z')).toBe('2026-11-30');
    expect(localDayOf(null)).toBe('');
  });

  it('a payout date picked in a date field is stored as that local day, which reads back as the same day', () => {
    const iso = localDayStartIso('2026-12-02');
    expect(localDay(new Date(iso))).toBe('2026-12-02');
  });
});

describe('wholeDayRange: a chosen range covers its first and last day whole (sonnet-B R11-1)', () => {
  it('From is the start of its day and To is the end of its day', () => {
    const { start, end } = wholeDayRange(new Date(2026, 11, 1, 15, 0), new Date(2026, 11, 31, 0, 0));
    expect(start).toEqual(new Date(2026, 11, 1, 0, 0, 0, 0));
    expect(end).toEqual(new Date(2026, 11, 31, 23, 59, 59, 999));
  });

  it('a booking that starts in the evening of the last day is inside the range', () => {
    const { end } = wholeDayRange(new Date(2026, 11, 1), new Date(2026, 11, 31));
    const lastEvening = new Date(2026, 11, 31, 19, 0).toISOString();
    expect(lastEvening <= end.toISOString()).toBe(true);
  });
});

describe('markPaidOutcome (opus-B R11-1)', () => {
  it('says how many were marked and how many failed, with the reason', async () => {
    const { markPaidOutcome } = await import('@/lib/marginSummary');
    expect(markPaidOutcome(2, 3, 'Network error.')).toBe('2 of 3 marked paid. 1 failed: Network error.');
    expect(markPaidOutcome(0, 2, 'Network error.')).toBe('0 of 2 marked paid. 2 failed: Network error.');
    expect(markPaidOutcome(0, 1, 'Network error.')).toBe('Network error.');
  });
});
