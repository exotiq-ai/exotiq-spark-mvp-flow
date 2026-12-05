import { describe, expect, it } from 'vitest';
import {
  claimSeverityBadge,
  claimStatusBadge,
  depositStatusBadge,
  documentStatusBadge,
  formatDay,
  payoutMethodLabel,
  payoutStatusBadge,
  recordStatusBadge,
} from '@/lib/statusLabels';

// Council round 2: Vault and Margin printed raw database keys in four casings ("active", "voided",
// "Completed", "Ach"). One sentence-case label map per status set, with the house badge variants.

describe('status badges never print the stored key', () => {
  it('documents', () => {
    expect(documentStatusBadge('active')).toEqual({ label: 'Active', variant: 'success' });
    expect(documentStatusBadge('expiring')).toEqual({ label: 'Expiring', variant: 'warning' });
    expect(documentStatusBadge('expired')).toEqual({ label: 'Expired', variant: 'destructive' });
    expect(documentStatusBadge('active', { signed: true })).toEqual({ label: 'Signed', variant: 'success' });
    expect(documentStatusBadge(null)).toEqual({ label: 'No status', variant: 'neutral' });
  });

  it('claims: status and severity', () => {
    expect(claimStatusBadge('open')).toEqual({ label: 'Open', variant: 'warning' });
    expect(claimStatusBadge('pending_review')).toEqual({ label: 'Pending review', variant: 'neutral' });
    expect(claimStatusBadge('resolved')).toEqual({ label: 'Resolved', variant: 'success' });
    expect(claimStatusBadge('rejected')).toEqual({ label: 'Rejected', variant: 'destructive' });
    expect(claimStatusBadge(undefined)).toEqual({ label: 'Open', variant: 'warning' });
    expect(claimSeverityBadge('minor')).toEqual({ label: 'Minor', variant: 'neutral' });
    expect(claimSeverityBadge('moderate')).toEqual({ label: 'Moderate', variant: 'warning' });
    expect(claimSeverityBadge('major')).toEqual({ label: 'Major', variant: 'destructive' });
  });

  it('partner payouts', () => {
    expect(payoutStatusBadge('pending')).toEqual({ label: 'Pending', variant: 'warning' });
    expect(payoutStatusBadge('scheduled')).toEqual({ label: 'Scheduled', variant: 'neutral' });
    expect(payoutStatusBadge('paid')).toEqual({ label: 'Paid', variant: 'success' });
    expect(payoutStatusBadge('voided')).toEqual({ label: 'Voided', variant: 'neutral' });
  });

  it('deposits and bookings in the deposit ledger', () => {
    expect(depositStatusBadge('held')).toEqual({ label: 'Held', variant: 'warning' });
    expect(depositStatusBadge('released')).toEqual({ label: 'Released', variant: 'success' });
    expect(depositStatusBadge('partially_withheld')).toEqual({ label: 'Partially withheld', variant: 'neutral' });
    expect(recordStatusBadge('pending_documents')).toEqual({ label: 'Pending documents', variant: 'neutral' });
  });

  it('humanises an unknown key in sentence case, neutral', () => {
    expect(payoutStatusBadge('ON_HOLD')).toEqual({ label: 'On hold', variant: 'neutral' });
    expect(claimSeverityBadge('total-loss')).toEqual({ label: 'Total loss', variant: 'neutral' });
  });
});

describe('payout method labels', () => {
  it('writes initialisms as initialisms', () => {
    expect(payoutMethodLabel('ach')).toBe('ACH');
    expect(payoutMethodLabel('ACH')).toBe('ACH');
    expect(payoutMethodLabel('wire')).toBe('Wire');
    expect(payoutMethodLabel('check')).toBe('Check');
    expect(payoutMethodLabel('bank_transfer')).toBe('Bank transfer');
  });
  it('shows a dash when none is set', () => {
    expect(payoutMethodLabel(null)).toBe('—');
    expect(payoutMethodLabel('')).toBe('—');
  });
});

describe('formatDay', () => {
  it('writes "MMM d, yyyy"', () => {
    expect(formatDay('2026-07-23T15:04:05Z')).toMatch(/^Jul 2[23], 2026$/);
  });
  it('reads a date-only value as that calendar day, whatever the time zone', () => {
    expect(formatDay('2026-07-23')).toBe('Jul 23, 2026');
    expect(formatDay('2026-01-01')).toBe('Jan 1, 2026');
  });
  it('returns the fallback for a missing or unreadable date', () => {
    expect(formatDay(null)).toBe('—');
    expect(formatDay('not a date', 'No date')).toBe('No date');
  });
});
