import { describe, expect, it } from 'vitest';
import { feedTime, formatTeamDate, formatTeamDateTime } from '@/lib/teamDateTime';

// Council round 2, area C (N6): one way to write a moment across Legal, Integrations, Marketplace, Data and the
// Audit Log, in the team's locale and never with seconds.
const UTC = { timeZone: 'UTC' } as const;

describe('team date and time', () => {
  it('writes a date and time as "MMM d, yyyy · h:mm a", with no seconds', () => {
    expect(formatTeamDateTime('2026-11-12T12:08:41Z', { ...UTC, locale: 'en-US' })).toBe('Nov 12, 2026 · 12:08 PM');
    expect(formatTeamDateTime('2026-09-16T09:36:23Z', { ...UTC, locale: 'en-US' })).toBe('Sep 16, 2026 · 9:36 AM');
  });

  it('writes a date alone as "MMM d, yyyy"', () => {
    expect(formatTeamDate('2026-08-11T13:17:00Z', { ...UTC, locale: 'en-US' })).toBe('Aug 11, 2026');
  });

  it('follows the team locale', () => {
    expect(formatTeamDateTime('2026-11-12T15:08:00Z', { ...UTC, locale: 'en-GB' })).toBe('12 Nov 2026 · 15:08');
  });

  it('defaults to en-US when no team locale is set, and uses plain spaces', () => {
    const out = formatTeamDateTime('2026-11-12T12:08:00Z', UTC);
    expect(out).toBe('Nov 12, 2026 · 12:08 PM');
    expect(out).not.toMatch(/[\u202f\u00a0]/);
  });

  it('is empty, not "Invalid Date", for a missing or unreadable value', () => {
    expect(formatTeamDateTime(null)).toBe('');
    expect(formatTeamDateTime('not a date')).toBe('');
    expect(formatTeamDate(undefined)).toBe('');
  });

  it('survives a locale the browser does not know', () => {
    expect(formatTeamDate('2026-08-11T13:17:00Z', { ...UTC, locale: 'not_a_locale' })).toContain('2026');
  });
});

describe('feed time', () => {
  const now = new Date('2026-12-02T12:00:00Z');

  it('is relative inside a week, with the full time in the title', () => {
    const out = feedTime('2026-12-02T09:00:00Z', { ...UTC, locale: 'en-US', now });
    expect(out.text).toMatch(/ago$/);
    expect(out.title).toBe('Dec 2, 2026 · 9:00 AM');
  });

  it('shows the date once a row is older than a week, so old rows can be told apart', () => {
    const out = feedTime('2026-11-12T12:08:00Z', { ...UTC, locale: 'en-US', now });
    expect(out.text).toBe('Nov 12, 2026');
    expect(out.title).toBe('Nov 12, 2026 · 12:08 PM');
  });

  it('is empty for an unreadable value', () => {
    expect(feedTime('', { now })).toEqual({ text: '', title: '' });
  });
});
