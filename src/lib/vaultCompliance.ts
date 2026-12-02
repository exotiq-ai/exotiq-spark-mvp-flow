// Vault → Documents compliance: one rule for the headline score, the chart and the category tiles
// (tested in src/test/councilBVaultCompliance.test.ts).
//
//   • Scope   — the four tracked categories. Agreements, invoices and other paperwork are not compliance items.
//   • States  — expired (past its expiry), expiring (expires within 30 days), compliant (everything else,
//               including documents with no expiry date). A document is in exactly one state.
//   • Score   — compliant ÷ tracked documents. "Expiring" is not counted as compliant and is never shown as expired.

export const EXPIRING_SOON_DAYS = 30;

export const COMPLIANCE_CATEGORIES = [
  { key: 'insurance', label: 'Insurance', match: ['insurance'] },
  { key: 'registration', label: 'Registration', match: ['registration'] },
  { key: 'inspection', label: 'Inspections', match: ['inspection'] },
  { key: 'license', label: 'Licenses', match: ['license', 'licence'] },
] as const;

export type ComplianceCategoryKey = (typeof COMPLIANCE_CATEGORIES)[number]['key'];
export type ComplianceState = 'compliant' | 'expiring' | 'expired';

interface ComplianceDocument {
  type?: string | null;
  expires_at?: string | Date | null;
}

export function documentComplianceState(doc: ComplianceDocument, now: Date): ComplianceState {
  if (!doc.expires_at) return 'compliant';
  const expiry = new Date(doc.expires_at).getTime();
  if (!Number.isFinite(expiry)) return 'compliant';
  if (expiry < now.getTime()) return 'expired';
  const daysUntil = (expiry - now.getTime()) / (1000 * 60 * 60 * 24);
  return daysUntil <= EXPIRING_SOON_DAYS ? 'expiring' : 'compliant';
}

export function complianceCategoryOf(doc: ComplianceDocument): ComplianceCategoryKey | null {
  const type = String(doc.type ?? '').toLowerCase();
  if (!type) return null;
  const found = COMPLIANCE_CATEGORIES.find((c) => c.match.some((stem) => type.includes(stem)));
  return found ? found.key : null;
}

export interface ComplianceCategorySummary {
  key: ComplianceCategoryKey;
  label: string;
  total: number;
  compliant: number;
  expiringSoon: number;
  expired: number;
  /** compliant ÷ total, whole number; 0 when the category has no documents. */
  percentage: number;
  status: 'compliant' | 'warning' | 'urgent';
}

export interface ComplianceSummary {
  categories: ComplianceCategorySummary[];
  total: number;
  compliant: number;
  expiringSoon: number;
  expired: number;
  percentage: number;
  status: 'empty' | 'good' | 'warning' | 'critical';
  /** Documents outside the tracked categories (agreements, invoices…): listed in Vault, not scored. */
  untracked: number;
}

export function complianceSummary(
  documents: readonly ComplianceDocument[] | null | undefined,
  now: Date = new Date(),
): ComplianceSummary {
  const categories: ComplianceCategorySummary[] = COMPLIANCE_CATEGORIES.map((c) => ({
    key: c.key,
    label: c.label,
    total: 0,
    compliant: 0,
    expiringSoon: 0,
    expired: 0,
    percentage: 0,
    status: 'compliant',
  }));
  let untracked = 0;

  for (const doc of documents ?? []) {
    const key = complianceCategoryOf(doc);
    const category = key ? categories.find((c) => c.key === key) : undefined;
    if (!category) {
      untracked += 1;
      continue;
    }
    category.total += 1;
    const state = documentComplianceState(doc, now);
    if (state === 'expired') category.expired += 1;
    else if (state === 'expiring') category.expiringSoon += 1;
    else category.compliant += 1;
  }

  for (const c of categories) {
    c.percentage = c.total > 0 ? Math.round((c.compliant / c.total) * 100) : 0;
    c.status = c.expired > 0 ? 'urgent' : c.expiringSoon > 0 ? 'warning' : 'compliant';
  }

  const sum = (pick: (c: ComplianceCategorySummary) => number) => categories.reduce((n, c) => n + pick(c), 0);
  const total = sum((c) => c.total);
  const compliant = sum((c) => c.compliant);
  const percentage = total > 0 ? Math.round((compliant / total) * 100) : 0;

  return {
    categories,
    total,
    compliant,
    expiringSoon: sum((c) => c.expiringSoon),
    expired: sum((c) => c.expired),
    percentage,
    status: total === 0 ? 'empty' : percentage >= 80 ? 'good' : percentage >= 50 ? 'warning' : 'critical',
    untracked,
  };
}
