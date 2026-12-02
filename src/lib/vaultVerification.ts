// Vault → Verification: who needs action, and the filter + paging of the customer list
// (tested in src/test/councilBVaultVerification.test.ts).

export const VERIFICATION_PAGE_SIZE = 20;
const EXPIRY_WARNING_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface VerificationCustomer {
  identity_status?: string | null;
  insurance_verified?: boolean | null;
  license_expiry?: string | null;
  insurance_expiry?: string | null;
}

const expiresWithin = (date: string | null | undefined, now: Date): boolean => {
  if (!date) return false;
  const t = new Date(date).getTime();
  return Number.isFinite(t) && t - now.getTime() <= EXPIRY_WARNING_DAYS * DAY_MS;
};

/**
 * A customer needs action when their ID is not verified, their insurance document is not on file, or a
 * licence / insurance date has passed or falls within 30 days.
 */
export function needsVerificationAction(c: VerificationCustomer, now: Date = new Date()): boolean {
  if (c.identity_status !== 'verified') return true;
  if (!c.insurance_verified) return true;
  return expiresWithin(c.license_expiry, now) || expiresWithin(c.insurance_expiry, now);
}

export type VerificationFilter = 'needs_action' | 'all';

/** The rows to render: filtered, then cut to the pages shown so far (never the whole customer base at once). */
export function verificationRows<T extends VerificationCustomer>(
  customers: readonly T[],
  opts: { filter: VerificationFilter; pagesShown: number; now?: Date },
): { rows: T[]; matching: number; remaining: number } {
  const now = opts.now ?? new Date();
  const matching =
    opts.filter === 'needs_action' ? customers.filter((c) => needsVerificationAction(c, now)) : [...customers];
  const limit = Math.max(1, opts.pagesShown) * VERIFICATION_PAGE_SIZE;
  const rows = matching.slice(0, limit);
  return { rows, matching: matching.length, remaining: matching.length - rows.length };
}
