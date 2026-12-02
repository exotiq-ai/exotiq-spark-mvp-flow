import { describe, expect, it } from 'vitest';
import { needsVerificationAction, verificationRows, VERIFICATION_PAGE_SIZE } from '@/lib/vaultVerification';

// Council round 1 (Vault → Verification): all 142 customers rendered in one list (27,856 px on a phone), the
// few who need action mixed in with everyone else.

const now = new Date('2026-12-02T12:00:00Z');
const verified = { identity_status: 'verified', insurance_verified: true, license_expiry: '2028-01-01', insurance_expiry: '2027-06-01' };

describe('who needs verification action', () => {
  it('a fully verified customer with valid dates does not', () => {
    expect(needsVerificationAction(verified, now)).toBe(false);
    expect(needsVerificationAction({ ...verified, license_expiry: null, insurance_expiry: null }, now)).toBe(false);
  });

  it('a missing ID check or insurance document does', () => {
    expect(needsVerificationAction({ ...verified, identity_status: null }, now)).toBe(true);
    expect(needsVerificationAction({ ...verified, identity_status: 'requires_input' }, now)).toBe(true);
    expect(needsVerificationAction({ ...verified, insurance_verified: false }, now)).toBe(true);
  });

  it('an expired or soon-expiring licence or insurance does', () => {
    expect(needsVerificationAction({ ...verified, license_expiry: '2026-11-01' }, now)).toBe(true);
    expect(needsVerificationAction({ ...verified, insurance_expiry: '2026-12-20' }, now)).toBe(true);
    expect(needsVerificationAction({ ...verified, insurance_expiry: '2027-01-15' }, now)).toBe(false);
  });
});

describe('verification list rows', () => {
  const customers = [
    ...Array.from({ length: 45 }, (_, i) => ({ id: `u${i}`, identity_status: null, insurance_verified: false })),
    ...Array.from({ length: 5 }, (_, i) => ({ id: `v${i}`, ...verified })),
  ];

  it('shows one page of the customers who need action by default', () => {
    const r = verificationRows(customers, { filter: 'needs_action', pagesShown: 1, now });
    expect(r.rows).toHaveLength(VERIFICATION_PAGE_SIZE);
    expect(r.matching).toBe(45);
    expect(r.remaining).toBe(25);
    expect(r.rows.every((c) => c.id.startsWith('u'))).toBe(true);
  });

  it('grows a page at a time and ends at the full list', () => {
    expect(verificationRows(customers, { filter: 'needs_action', pagesShown: 2, now }).remaining).toBe(5);
    const all = verificationRows(customers, { filter: 'all', pagesShown: 3, now });
    expect(all.rows).toHaveLength(50);
    expect(all.remaining).toBe(0);
  });

  it('never renders nothing because of a bad page count', () => {
    expect(verificationRows(customers, { filter: 'all', pagesShown: 0, now }).rows).toHaveLength(VERIFICATION_PAGE_SIZE);
  });
});
