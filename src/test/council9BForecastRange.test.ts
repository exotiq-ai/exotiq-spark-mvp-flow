import { describe, expect, it } from 'vitest';
import { format } from 'date-fns';
import { forecastDayCount, forecastPresetRange } from '@/lib/motoriq/forecastRange';

// Council round 8 → 9, area B (fable-B R8-3): "14 days" showed fifteen days. Every preset now covers exactly its
// number of days, today included.

describe('forecastPresetRange', () => {
  const today = new Date(2026, 11, 2, 15, 30);

  it.each([7, 14, 30, 60])('%i days: starts today, ends %i − 1 days later, counts exactly that many', (days) => {
    const { from, to } = forecastPresetRange(days, today);
    expect(format(from, 'yyyy-MM-dd')).toBe('2026-12-02');
    expect(forecastDayCount(from, to)).toBe(days);
  });

  it('14 days is Dec 2 – 15', () => {
    const { from, to } = forecastPresetRange(14, today);
    expect(format(from, 'MMM d')).toBe('Dec 2');
    expect(format(to, 'MMM d')).toBe('Dec 15');
  });

  it('7 days crossing a month end is Dec 28 – Jan 3', () => {
    const { from, to } = forecastPresetRange(7, new Date(2026, 11, 28, 23, 59));
    expect(format(from, 'MMM d')).toBe('Dec 28');
    expect(format(to, 'MMM d, yyyy')).toBe('Jan 3, 2027');
  });
});

describe('forecastDayCount', () => {
  it('counts calendar days, both ends included, whatever the times of day', () => {
    expect(forecastDayCount(new Date(2026, 11, 2, 23, 0), new Date(2026, 11, 2, 1, 0))).toBe(1);
    expect(forecastDayCount(new Date(2026, 11, 2, 23, 0), new Date(2026, 11, 3, 1, 0))).toBe(2);
  });

  it('a reversed range counts as one day, never zero or less', () => {
    expect(forecastDayCount(new Date(2026, 11, 5), new Date(2026, 11, 2))).toBe(1);
  });
});
