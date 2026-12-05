import { describe, expect, it } from 'vitest';
import { verificationLevel, verificationLevelLabel, verificationState } from '@/lib/vaultVerification';

// Council round 7 → 8, area B (opus-B R7-2): the summary cell and the row status share one rule and one name.
// "ID verified · doc on file" read 0 above rows whose ID pill said "ID verified"; it now says "Fully verified".
describe('Vault verification level: one rule and one label for the rail cell and the row', () => {
  const cases = [
    { c: { identity_status: 'verified', insurance_verified: true }, level: 'verified', label: 'Fully verified' },
    { c: { identity_status: 'verified', insurance_verified: false }, level: 'partial', label: 'Partly verified' },
    { c: { identity_status: 'pending', insurance_verified: true }, level: 'partial', label: 'Partly verified' },
    { c: { identity_status: null, insurance_verified: null }, level: 'unverified', label: 'Unverified' },
  ] as const;

  it.each(cases)('$level', ({ c, level, label }) => {
    expect(verificationLevel(c)).toBe(level);
    expect(verificationLevelLabel[verificationLevel(c)]).toBe(label);
    // The row's level is exactly the summary cell that counts it.
    expect(verificationState(c, level)).toBe(true);
  });

  it('no label starts with the words of the per-row ID pill', () => {
    for (const label of Object.values(verificationLevelLabel)) expect(label.startsWith('ID verified')).toBe(false);
  });
});
