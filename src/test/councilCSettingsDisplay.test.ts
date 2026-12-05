import { describe, expect, it } from 'vitest';
import { formatLocationAddress, formatTimeZoneLabel } from '@/lib/locationDisplay';
import { orderVehiclesForReadiness, vehicleListingBadge } from '@/lib/marketplaceReadinessDisplay';
import { canSavePreferences } from '@/lib/notificationPrefsGuard';

// Council round 1, area C: Settings sections.
describe('location address line', () => {
  it('does not repeat city, state and zip when the address already holds them', () => {
    expect(
      formatLocationAddress({
        address: '100 Example Rd, Springfield, AZ 85000',
        city: 'Springfield',
        state: 'AZ',
        zip_code: '85000',
      }),
    ).toBe('100 Example Rd, Springfield, AZ 85000');
  });

  it('adds the parts a street-only address is missing', () => {
    expect(
      formatLocationAddress({ address: '100 Example Rd', city: 'Springfield', state: 'AZ', zip_code: '85000' }),
    ).toBe('100 Example Rd, Springfield, AZ 85000');
  });

  it('adds only what is missing', () => {
    expect(
      formatLocationAddress({ address: '100 Example Rd, Springfield', city: 'springfield', state: 'AZ', zip_code: null }),
    ).toBe('100 Example Rd, Springfield, AZ');
  });

  it('does not mistake letters inside a word for the state', () => {
    // "AZ" appears inside "Plaza"; the state must still be added.
    expect(formatLocationAddress({ address: '5 Plaza Way', city: null, state: 'AZ', zip_code: null })).toBe('5 Plaza Way, AZ');
  });

  it('works without an address, and returns an empty string for nothing', () => {
    expect(formatLocationAddress({ address: null, city: 'Springfield', state: 'AZ', zip_code: '85000' })).toBe('Springfield, AZ 85000');
    expect(formatLocationAddress({ address: '', city: '', state: null, zip_code: undefined })).toBe('');
  });
});

describe('time zone label', () => {
  const january = new Date('2026-01-15T12:00:00Z');
  const july = new Date('2026-07-15T12:00:00Z');

  it('names the place and the abbreviation instead of the IANA identifier', () => {
    expect(formatTimeZoneLabel('America/Phoenix', january)).toBe('Phoenix time (MST)');
    expect(formatTimeZoneLabel('America/New_York', january)).toBe('New York time (EST)');
    expect(formatTimeZoneLabel('America/New_York', july)).toBe('New York time (EDT)');
  });

  it('uses the last part of a three-part zone', () => {
    expect(formatTimeZoneLabel('America/Argentina/Buenos_Aires', january)).toMatch(/^Buenos Aires time \(/);
  });

  it('never throws on an unknown zone; it shows it without the slashes and underscores', () => {
    expect(formatTimeZoneLabel('Mars/Olympus_Mons', january)).toBe('Olympus Mons time');
    expect(formatTimeZoneLabel('', january)).toBe('');
  });
});

describe('marketplace vehicle readiness list', () => {
  const v = (id: string, label: string, ready: boolean) => ({ id, label, ready });

  it('puts the vehicles that are not ready first, each group by name', () => {
    const ordered = orderVehiclesForReadiness([v('1', 'Zeta', true), v('2', 'Beta', false), v('3', 'Alpha', true), v('4', 'Alpha', false)]);
    expect(ordered.map((x) => x.id)).toEqual(['4', '2', '3', '1']);
  });

  it('does not change the list it was given', () => {
    const input = [v('1', 'B', true), v('2', 'A', false)];
    orderVehiclesForReadiness(input);
    expect(input.map((x) => x.id)).toEqual(['1', '2']);
  });

  it('never shows a bare "Visible" beside a vehicle that is not ready', () => {
    // Round 3 (Sonnet M4, Fable M6): a not-ready row has no badge; its "Needs:" line says why.
    expect(vehicleListingBadge({ ready: true, marketplace_visible: true })).toEqual({ label: 'Listed', variant: 'success' });
    expect(vehicleListingBadge({ ready: false, marketplace_visible: true })).toBeNull();
    expect(vehicleListingBadge({ ready: true, marketplace_visible: false })).toEqual({ label: 'Ready', variant: 'neutral' });
    expect(vehicleListingBadge({ ready: false, marketplace_visible: false })).toBeNull();
  });
});

describe('notification preferences: when Save is allowed', () => {
  it('is blocked while loading and after a failed load, so defaults never overwrite stored choices', () => {
    expect(canSavePreferences({ loading: true, loadFailed: false, saving: false })).toBe(false);
    expect(canSavePreferences({ loading: false, loadFailed: true, saving: false })).toBe(false);
  });

  it('is allowed after a good load, and not while a save is running', () => {
    expect(canSavePreferences({ loading: false, loadFailed: false, saving: false })).toBe(true);
    expect(canSavePreferences({ loading: false, loadFailed: false, saving: true })).toBe(false);
  });
});
