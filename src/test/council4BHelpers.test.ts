import { describe, expect, it } from 'vitest';
import { documentRowStatus } from '@/lib/vaultCompliance';
import { formatDayRange } from '@/lib/statusLabels';
import { unpaidPaymentRequests } from '@/lib/vaultPayments';
import { pctRange, plainEventName } from '@/lib/eventImpact';
import { forVoice } from '@/lib/motoriq/voice';
import { formatMoneyInText } from '@/lib/alertText';
import { MOTORIQ_TAB_IDS } from '@/lib/motoriqPricingView';
import { resolveTab, tabFromSearch } from '@/lib/moduleTabParam';

// Council round 3, area B: the rules behind the round-4 fixes.

describe('Vault document row: badge and date from the dated rule', () => {
  const now = new Date('2026-12-02T15:00:00Z');

  it('a passed expiry is "Expired <date>" whatever the stored status says', () => {
    for (const status of ['active', 'expiring', 'valid', null]) {
      const row = documentRowStatus({ status, expires_at: '2025-11-29T12:00:00Z' }, now);
      expect(row.badge).toEqual({ label: 'Expired', variant: 'destructive' });
      expect(row.dateLine).toBe('Expired Nov 29, 2025');
    }
  });

  it('within 30 days is "Expiring"; further out is "Active" even when the stored key still says expiring', () => {
    expect(documentRowStatus({ status: 'active', expires_at: '2026-12-20T12:00:00Z' }, now).badge.label).toBe('Expiring');
    const far = documentRowStatus({ status: 'expiring', expires_at: '2027-06-01T12:00:00Z' }, now);
    expect(far.badge).toEqual({ label: 'Active', variant: 'success' });
    expect(far.dateLine).toBe('Expires Jun 1, 2027');
  });

  it('keeps what the date cannot say: archived, pending, no expiry, signed', () => {
    expect(documentRowStatus({ status: 'archived', expires_at: '2027-06-01T12:00:00Z' }, now).badge.label).toBe('Archived');
    expect(documentRowStatus({ status: 'pending', expires_at: null }, now)).toEqual({
      badge: { label: 'Pending', variant: 'warning' },
      dateLine: 'No expiry',
    });
    const signed = documentRowStatus({ status: 'active', signed_at: '2026-11-20T12:00:00Z', expires_at: '2025-01-01' }, now);
    expect(signed.badge.label).toBe('Signed');
    expect(signed.dateLine).toBe('Signed Nov 20, 2026');
  });
});

describe('house date ranges', () => {
  it('writes the range the design system sets', () => {
    expect(formatDayRange('2026-11-08', '2026-11-15')).toBe('Nov 8 – 15, 2026');
    expect(formatDayRange('2026-11-28', '2026-12-05')).toBe('Nov 28 – Dec 5, 2026');
    expect(formatDayRange('2026-12-28', '2027-01-03')).toBe('Dec 28, 2026 – Jan 3, 2027');
    expect(formatDayRange('2026-11-08', '2026-11-08')).toBe('Nov 8, 2026');
    expect(formatDayRange('2026-11-08', null)).toBe('Nov 8, 2026');
    expect(formatDayRange(null, '2026-11-08')).toBe('—');
  });

  it('percent ranges use the en dash, and the voice still reads them as words', () => {
    // Round 6: at the model's +35% cap the figure is the cap itself, never "35–40%" (opus-B R5-1).
    expect(pctRange(37)).toBe('35%');
    expect(pctRange(22)).toBe('20–25%');
    expect(pctRange(4)).toBe('3–5%');
    expect(forVoice(`modeled +${pctRange(27)} for exotics`)).toBe('modeled up 25 to 30 percent for exotics');
  });
});

describe('money owed: Pulse counts payment requests, never the Exotiq charge', () => {
  it('keeps pending and overdue requests and drops fee rows and paid ones', () => {
    const rows = [
      { id: 'a', payment_status: 'pending', payment_type: 'rental' },
      { id: 'b', payment_status: 'overdue', payment_type: 'balance' },
      { id: 'c', payment_status: 'pending', payment_type: 'fee' },
      { id: 'd', payment_status: 'pending', payment_type: 'extension_fees' },
      { id: 'e', payment_status: 'completed', payment_type: 'rental' },
      { id: 'f', payment_status: 'Pending ', payment_type: null },
    ];
    expect(unpaidPaymentRequests(rows).map((r) => r.id)).toEqual(['a', 'b', 'f']);
    expect(unpaidPaymentRequests(null)).toEqual([]);
  });
});

describe('text from feeds and functions, cleaned on display', () => {
  it('strips markup from an event name', () => {
    expect(plainEventName('Desert Classic All Ar[b]ian Horse Show')).toBe('Desert Classic All Arian Horse Show');
    expect(plainEventName('[url=https://x.test]Art Week[/url]  <b>Miami</b>')).toBe('Art Week Miami');
    expect(plainEventName(null)).toBe('');
  });

  it('formats raw alert amounts with the money format', () => {
    expect(formatMoneyInText('Renter owes on booking for Audi S8 ($5028)')).toBe('Renter owes on booking for Audi S8 ($5,028)');
    expect(formatMoneyInText('Deposit of $941 due, $1028.5 total')).toBe('Deposit of $941 due, $1,028.50 total');
    expect(formatMoneyInText('Already $1,234 formatted')).toBe('Already $1,234 formatted');
    expect(formatMoneyInText(null)).toBe('');
  });
});

describe('MotorIQ tabs after the owner removed "Rate Tiers"', () => {
  it('has no rate-tiers tab, and an old ?tab=rate-tiers link opens the first tab', () => {
    expect(MOTORIQ_TAB_IDS).toEqual(['overview', 'calendar', 'pricing', 'forecast']);
    expect(tabFromSearch('?tab=rate-tiers', MOTORIQ_TAB_IDS)).toBeNull();
    expect(resolveTab('?tab=rate-tiers', MOTORIQ_TAB_IDS)).toBe('overview');
    expect(resolveTab('?tab=forecast', MOTORIQ_TAB_IDS)).toBe('forecast');
  });
});
