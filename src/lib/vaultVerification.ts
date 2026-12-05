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

/** The four states the Verification summary row counts; each of its cells is also the list's filter. */
export type VerificationState = 'verified' | 'partial' | 'unverified' | 'expiring';

/**
 * One rule for the summary counts and the filter they apply (round 6, opus-B R6-4): ID verified and insurance
 * on file; one of the two; neither; a licence or insurance date passed or within 30 days.
 */
export function verificationState(c: VerificationCustomer, state: VerificationState, now: Date = new Date()): boolean {
  const id = c.identity_status === 'verified';
  const insurance = !!c.insurance_verified;
  switch (state) {
    case 'verified':
      return id && insurance;
    case 'partial':
      return id !== insurance;
    case 'unverified':
      return !id && !insurance;
    case 'expiring':
      return expiresWithin(c.license_expiry, now) || expiresWithin(c.insurance_expiry, now);
  }
}

/** Where a customer stands on documents: the row status and the summary cell that counts it. */
export type VerificationLevel = Exclude<VerificationState, 'expiring'>;

export function verificationLevel(c: VerificationCustomer): VerificationLevel {
  if (verificationState(c, 'verified')) return 'verified';
  if (verificationState(c, 'partial')) return 'partial';
  return 'unverified';
}

/**
 * One name per level for the rail cell and the row (round 7, opus-B R7-2). "Fully verified", not "ID verified ·
 * doc on file": that began with the words of the per-row ID pill, so a 0 above rows reading "ID verified" looked
 * like a counting bug.
 */
export const verificationLevelLabel: Record<VerificationLevel, string> = {
  verified: 'Fully verified',
  partial: 'Partly verified',
  unverified: 'Unverified',
};

export type VerificationFilter = 'needs_action' | 'all' | VerificationState;

/**
 * Whether a summary cell is offered as a filter: not when it would list nobody, and not when it would list
 * everyone (a filter equal to "All customers" filters nothing; round 6, opus-B R6-4).
 */
export function offersVerificationFilter(count: number, total: number): boolean {
  return count > 0 && count < total;
}

/**
 * The rows to render: filtered, then cut to the pages shown so far (never the whole customer base at once).
 * "All" lists the customers who need action first, so the list still opens on the work.
 */
export function verificationRows<T extends VerificationCustomer>(
  customers: readonly T[],
  opts: { filter: VerificationFilter; pagesShown: number; now?: Date },
): { rows: T[]; matching: number; remaining: number } {
  const now = opts.now ?? new Date();
  const filter = opts.filter;
  let matching: T[];
  if (filter === 'needs_action') matching = customers.filter((c) => needsVerificationAction(c, now));
  else if (filter === 'all')
    matching = [
      ...customers.filter((c) => needsVerificationAction(c, now)),
      ...customers.filter((c) => !needsVerificationAction(c, now)),
    ];
  else matching = customers.filter((c) => verificationState(c, filter, now));
  const limit = Math.max(1, opts.pagesShown) * VERIFICATION_PAGE_SIZE;
  const rows = matching.slice(0, limit);
  return { rows, matching: matching.length, remaining: matching.length - rows.length };
}
