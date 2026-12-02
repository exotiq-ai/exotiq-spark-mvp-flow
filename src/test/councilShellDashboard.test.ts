import { describe, it, expect } from 'vitest';
import { describeActivity } from '@/lib/dashboardActivity';
import { digestWeekLabel, isDigestStale } from '@/lib/dashboardDigest';

describe('describeActivity (one line of the dashboard activity list)', () => {
  it('says who did what for a team action', () => {
    expect(describeActivity({ activity_type: 'booking_created', user_name: 'Dana Okafor' })).toEqual({
      actor: 'Dana Okafor',
      text: 'created a booking',
      detail: null,
      bookingId: null,
    });
  });

  it('does not credit a teammate with a request that came from the booking site', () => {
    const line = describeActivity({
      activity_type: 'marketplace_booking_created',
      user_name: 'Dana Okafor',
      entity_type: 'booking',
      entity_id: 'b-1',
      metadata: { booking_ref: 'BK-00042', vehicle_slug: 'blue-coupe' },
    });
    expect(line.actor).toBeNull();
    expect(line.text).toBe('New booking request from your booking site');
    expect(line.detail).toBe('BK-00042');
    expect(line.bookingId).toBe('b-1');
  });

  it('names the teammate who approved a request', () => {
    const line = describeActivity({
      activity_type: 'marketplace_booking_approved',
      user_name: 'Dana Okafor',
      entity_type: 'booking',
      entity_id: 'b-2',
      metadata: { booking_ref: 'BK-00043' },
    });
    expect(line).toEqual({ actor: 'Dana Okafor', text: 'approved a booking request', detail: 'BK-00043', bookingId: 'b-2' });
  });

  it('never prints a raw event name with underscores', () => {
    const line = describeActivity({ activity_type: 'vehicle_photo_reordered', user_name: null });
    expect(line.actor).toBe('A teammate');
    expect(line.text).toBe('vehicle photo reordered');
    expect(line.text).not.toMatch(/_/);
  });

  it('ignores a booking reference that is not text, and an entity that is not a booking', () => {
    const line = describeActivity({
      activity_type: 'customer_added',
      user_name: 'Dana Okafor',
      entity_type: 'customer',
      entity_id: 'c-9',
      metadata: { booking_ref: 42 },
    });
    expect(line.detail).toBeNull();
    expect(line.bookingId).toBeNull();
  });
});

describe('digestWeekLabel (the dates a weekly digest covers)', () => {
  it('writes one month once', () => {
    expect(digestWeekLabel('2026-11-08T12:00:00Z', '2026-11-15T12:00:00Z')).toBe('Nov 8 – 15');
  });

  it('writes both months when the week crosses a month end', () => {
    expect(digestWeekLabel('2026-11-28T12:00:00Z', '2026-12-05T12:00:00Z')).toBe('Nov 28 – Dec 5');
  });

  it('falls back to the start date when the end is unknown', () => {
    expect(digestWeekLabel('2026-11-08T12:00:00Z', null)).toBe('Week of Nov 8');
  });

  it('does not throw on an unreadable date', () => {
    expect(digestWeekLabel('not a date', undefined)).toBe('Last digest');
  });
});

describe('isDigestStale (is the digest still about the latest week?)', () => {
  const now = new Date('2026-12-02T18:00:00Z');

  it('is fresh while less than a week has passed since the week it covers ended', () => {
    expect(isDigestStale('2026-11-22T12:00:00Z', '2026-11-29T12:00:00Z', now)).toBe(false);
  });

  it('is stale once a newer full week exists', () => {
    expect(isDigestStale('2026-11-08T12:00:00Z', '2026-11-15T12:00:00Z', now)).toBe(true);
  });

  it('assumes a seven-day week when the end date is missing', () => {
    expect(isDigestStale('2026-11-22T12:00:00Z', null, now)).toBe(false);
    expect(isDigestStale('2026-11-08T12:00:00Z', undefined, now)).toBe(true);
  });

  it('treats an unreadable date as stale, so old figures are never shown as current', () => {
    expect(isDigestStale('not a date', null, now)).toBe(true);
  });
});
