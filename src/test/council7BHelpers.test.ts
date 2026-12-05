import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { offersVerificationFilter, verificationRows, verificationState } from '@/lib/vaultVerification';
import { eventWithPlace } from '@/lib/motoriq/insights';

// Council round 6 → 7, area B: the MotorIQ headline no longer repeats the city, and Vault → Verification has
// one filter (its summary cells) counted and filtered by one rule.

describe('event headline place (sonnet-B R6-3)', () => {
  it('leaves out the city when the event name already carries it', () => {
    expect(eventWithPlace('Art Basel Miami', 'Miami')).toBe('Art Basel Miami');
    expect(eventWithPlace('miami boat show', 'Miami')).toBe('miami boat show');
    expect(eventWithPlace('Las Vegas Grand Prix', 'Las Vegas')).toBe('Las Vegas Grand Prix');
  });

  it('adds it otherwise, and does not match inside another word', () => {
    expect(eventWithPlace('Boat Show', 'Miami')).toBe('Boat Show in Miami');
    expect(eventWithPlace('Miamisburg Fair', 'Miami')).toBe('Miamisburg Fair in Miami');
    expect(eventWithPlace('Art Week', '')).toBe('Art Week');
  });
});

describe('Verification states and filters (opus-B R6-4)', () => {
  const now = new Date('2026-12-02T12:00:00Z');
  const verified = { identity_status: 'verified', insurance_verified: true, license_expiry: '2028-01-01', insurance_expiry: null };
  const partial = { identity_status: 'verified', insurance_verified: false };
  const none = { identity_status: null, insurance_verified: false };
  const expiring = { ...verified, license_expiry: '2026-12-20' };

  it('one rule per state', () => {
    expect(verificationState(verified, 'verified', now)).toBe(true);
    expect(verificationState(partial, 'partial', now)).toBe(true);
    expect(verificationState(none, 'unverified', now)).toBe(true);
    expect(verificationState(expiring, 'expiring', now)).toBe(true);
    expect(verificationState(verified, 'expiring', now)).toBe(false);
  });

  it('a filter is offered only when it lists some but not all', () => {
    expect(offersVerificationFilter(0, 10)).toBe(false);
    expect(offersVerificationFilter(10, 10)).toBe(false);
    expect(offersVerificationFilter(3, 10)).toBe(true);
  });

  it('a state filter lists that state; "All" lists those who need action first', () => {
    const list = [
      { id: 'a', ...verified },
      { id: 'b', ...none },
      { id: 'c', ...partial },
    ];
    expect(verificationRows(list, { filter: 'unverified', pagesShown: 1, now }).rows.map((c) => c.id)).toEqual(['b']);
    expect(verificationRows(list, { filter: 'all', pagesShown: 1, now }).rows.map((c) => c.id)).toEqual(['b', 'c', 'a']);
  });
});

describe('search fields fit a 375 px phone (sonnet-B R6-2, opus-B R6-3)', () => {
  const files = [
    'src/components/dashboard/VaultEnhanced.tsx',
    'src/components/dashboard/PaymentsSection.tsx',
    'src/components/dashboard/VerificationSection.tsx',
    'src/components/dashboard/DamageClaimsSection.tsx',
    'src/components/rari/RariSearchDialog.tsx',
  ];

  it('every search placeholder is short "Search <things>", with no trailing dots', () => {
    for (const file of files) {
      const source = readFileSync(resolve(process.cwd(), file), 'utf8');
      const placeholders = [...source.matchAll(/placeholder="(Search[^"]*)"/g)].map((m) => m[1]);
      expect(placeholders.length, file).toBeGreaterThan(0);
      for (const p of placeholders) expect(p, file).toMatch(/^Search [a-z]+$/);
    }
    expect(readFileSync(resolve(process.cwd(), files[0]), 'utf8')).toContain('placeholder="Search documents"');
  });
});
