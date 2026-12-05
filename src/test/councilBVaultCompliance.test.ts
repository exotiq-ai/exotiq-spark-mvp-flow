import { describe, expect, it } from 'vitest';
import { complianceSummary, documentComplianceState } from '@/lib/vaultCompliance';

// Council round 1 (Vault → Documents): "65% · 11 of 17 items compliant" sat directly above "38% Compliant".
// One block counted every document (signed agreements and invoices included) and treated "expiring soon" as
// compliant; the other counted four categories and did not. Expired insurance was also labelled "2 expiring".
// One rule now: the four tracked categories, three states that never overlap.

const now = new Date('2026-12-02T12:00:00Z');
const day = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(now.getTime() + days * day).toISOString();
const doc = (type: string, expires_at: string | null) => ({ type, expires_at });

describe('document compliance state', () => {
  it('has three states that never overlap', () => {
    expect(documentComplianceState(doc('insurance', at(-1)), now)).toBe('expired');
    expect(documentComplianceState(doc('insurance', at(10)), now)).toBe('expiring');
    expect(documentComplianceState(doc('insurance', at(30)), now)).toBe('expiring');
    expect(documentComplianceState(doc('insurance', at(31)), now)).toBe('compliant');
    expect(documentComplianceState(doc('insurance', null), now)).toBe('compliant');
  });
});

describe('compliance summary', () => {
  const documents = [
    doc('insurance', at(-40)),
    doc('Insurance', at(-2)),
    doc('registration', at(200)),
    doc('vehicle_registration', at(12)),
    doc('inspection', null),
    doc('drivers_license', at(90)),
    doc('rental_agreement', null),
    doc('invoice', null),
    doc(null as unknown as string, null),
  ];
  const s = complianceSummary(documents, now);

  it('scores only the tracked categories, with one percentage', () => {
    expect(s.total).toBe(6);
    expect(s.compliant).toBe(3);
    expect(s.expiringSoon).toBe(1);
    expect(s.expired).toBe(2);
    expect(s.percentage).toBe(50);
    expect(s.status).toBe('warning');
    expect(s.untracked).toBe(3);
  });

  it('reports expired apart from expiring, per category', () => {
    const byKey = Object.fromEntries(s.categories.map((c) => [c.key, c]));
    expect(byKey.insurance).toMatchObject({ label: 'Insurance', total: 2, compliant: 0, expiringSoon: 0, expired: 2, percentage: 0, status: 'urgent' });
    expect(byKey.registration).toMatchObject({ total: 2, compliant: 1, expiringSoon: 1, expired: 0, percentage: 50, status: 'warning' });
    expect(byKey.inspection).toMatchObject({ total: 1, compliant: 1, percentage: 100, status: 'compliant' });
    expect(byKey.license).toMatchObject({ total: 1, compliant: 1, status: 'compliant' });
  });

  it('the category figures add up to the headline', () => {
    const sum = (k: 'total' | 'compliant' | 'expiringSoon' | 'expired') => s.categories.reduce((n, c) => n + c[k], 0);
    expect(sum('total')).toBe(s.total);
    expect(sum('compliant')).toBe(s.compliant);
    expect(sum('expiringSoon')).toBe(s.expiringSoon);
    expect(sum('expired')).toBe(s.expired);
  });

  it('grades the headline and handles no documents', () => {
    expect(complianceSummary([doc('insurance', null)], now)).toMatchObject({ percentage: 100, status: 'good' });
    expect(complianceSummary([doc('insurance', at(-1))], now)).toMatchObject({ percentage: 0, status: 'critical' });
    expect(complianceSummary([], now)).toMatchObject({ total: 0, percentage: 0, status: 'empty' });
    expect(complianceSummary(null, now)).toMatchObject({ total: 0, status: 'empty' });
    expect(complianceSummary([doc('invoice', null)], now)).toMatchObject({ total: 0, status: 'empty', untracked: 1 });
  });
});
