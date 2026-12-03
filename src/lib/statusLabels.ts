// One sentence-case label map per status set, shared by Vault and Margin (tested in
// src/test/council3BStatusLabels.test.ts). A stored key is never shown as it is: round 2 found "active",
// "voided", "Completed" and "Ach" on neighbouring screens. Variants are the house Badge variants;
// `secondary` is not a status colour.
import { format, isValid, parseISO } from 'date-fns';

export type StatusBadgeVariant = 'success' | 'warning' | 'destructive' | 'neutral';

export interface StatusBadge {
  label: string;
  variant: StatusBadgeVariant;
}

type StatusMap = Record<string, StatusBadge>;

const normalise = (status: string | null | undefined) => (status ?? '').trim().toLowerCase();

/** "pending_review" → "Pending review". */
export function sentenceCase(key: string | null | undefined): string {
  const words = normalise(key).replace(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : '';
}

const lookup = (map: StatusMap, status: string | null | undefined, empty: StatusBadge): StatusBadge => {
  const key = normalise(status);
  if (!key) return empty;
  return map[key] ?? { label: sentenceCase(key), variant: 'neutral' };
};

const DOCUMENT_STATUS: StatusMap = {
  active: { label: 'Active', variant: 'success' },
  valid: { label: 'Active', variant: 'success' },
  expiring: { label: 'Expiring', variant: 'warning' },
  expiring_soon: { label: 'Expiring', variant: 'warning' },
  expired: { label: 'Expired', variant: 'destructive' },
  pending: { label: 'Pending', variant: 'warning' },
  archived: { label: 'Archived', variant: 'neutral' },
};

/** Vault document status. A signed document says "Signed" whatever its stored status. */
export function documentStatusBadge(status: string | null | undefined, options: { signed?: boolean } = {}): StatusBadge {
  if (options.signed) return { label: 'Signed', variant: 'success' };
  return lookup(DOCUMENT_STATUS, status, { label: 'No status', variant: 'neutral' });
}

const CLAIM_STATUS: StatusMap = {
  open: { label: 'Open', variant: 'warning' },
  pending_review: { label: 'Pending review', variant: 'neutral' },
  in_review: { label: 'In review', variant: 'neutral' },
  resolved: { label: 'Resolved', variant: 'success' },
  closed: { label: 'Closed', variant: 'neutral' },
  rejected: { label: 'Rejected', variant: 'destructive' },
};

/** Damage claim status. A claim with no status is open. */
export const claimStatusBadge = (status: string | null | undefined): StatusBadge =>
  lookup(CLAIM_STATUS, status, CLAIM_STATUS.open);

const CLAIM_SEVERITY: StatusMap = {
  // Minor damage is still damage, not a success: neutral.
  minor: { label: 'Minor', variant: 'neutral' },
  moderate: { label: 'Moderate', variant: 'warning' },
  major: { label: 'Major', variant: 'destructive' },
  severe: { label: 'Severe', variant: 'destructive' },
};

export const claimSeverityBadge = (severity: string | null | undefined): StatusBadge =>
  lookup(CLAIM_SEVERITY, severity, { label: 'Not rated', variant: 'neutral' });

const PAYOUT_STATUS: StatusMap = {
  pending: { label: 'Pending', variant: 'warning' },
  scheduled: { label: 'Scheduled', variant: 'neutral' },
  paid: { label: 'Paid', variant: 'success' },
  voided: { label: 'Voided', variant: 'neutral' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
};

/** Partner payout status (Margin → Payouts, partner statements). */
export const payoutStatusBadge = (status: string | null | undefined): StatusBadge =>
  lookup(PAYOUT_STATUS, status, PAYOUT_STATUS.pending);

const DEPOSIT_STATUS: StatusMap = {
  held: { label: 'Held', variant: 'warning' },
  authorized: { label: 'Authorised', variant: 'warning' },
  pending: { label: 'Pending', variant: 'warning' },
  released: { label: 'Released', variant: 'success' },
  returned: { label: 'Returned', variant: 'success' },
  refunded: { label: 'Refunded', variant: 'success' },
  captured: { label: 'Withheld', variant: 'neutral' },
  withheld: { label: 'Withheld', variant: 'neutral' },
  none: { label: 'No deposit', variant: 'neutral' },
};

/** Security deposit status (Margin → Deposits). */
export const depositStatusBadge = (status: string | null | undefined): StatusBadge =>
  lookup(DEPOSIT_STATUS, status, DEPOSIT_STATUS.none);

const RECORD_STATUS: StatusMap = {
  confirmed: { label: 'Confirmed', variant: 'success' },
  active: { label: 'Active', variant: 'success' },
  completed: { label: 'Completed', variant: 'neutral' },
  pending: { label: 'Pending', variant: 'warning' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
  declined: { label: 'Declined', variant: 'neutral' },
};

/** A booking's status where it is shown as context beside another record (deposit ledger, statements). */
export const recordStatusBadge = (status: string | null | undefined): StatusBadge =>
  lookup(RECORD_STATUS, status, { label: 'No status', variant: 'neutral' });

const IDENTITY_STATUS: StatusMap = {
  verified: { label: 'ID verified', variant: 'success' },
  created: { label: 'Link sent', variant: 'neutral' },
  processing: { label: 'Processing', variant: 'neutral' },
  requires_input: { label: 'Action needed', variant: 'warning' },
  manual_review: { label: 'Needs review', variant: 'destructive' },
  canceled: { label: 'Canceled', variant: 'neutral' },
  redacted: { label: 'Expired / redacted', variant: 'neutral' },
};

/**
 * A customer's ID check (Stripe Identity) in Vault → Verification, as a house badge: one of the four state
 * variants, never a hand-built outline (round 5, fable-B R5-5). "ID verified · Jul 28, 2026" when the date is
 * known. Null when no check was ever started.
 */
export function identityStatusBadge(
  status: string | null | undefined,
  verifiedAt?: string | null,
): StatusBadge | null {
  const key = normalise(status);
  if (!key) return null;
  const badge = IDENTITY_STATUS[key] ?? { label: sentenceCase(key), variant: 'neutral' as const };
  if (key === 'verified' && verifiedAt) {
    const day = formatDay(verifiedAt, '');
    if (day) return { ...badge, label: `ID verified · ${day}` };
  }
  return badge;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A licence or insurance expiry as a badge: "Expired", "12 days left" (within 30 days) or "Valid".
 * Null when no date is on file. "Valid" was a filled Gulf Blue badge and "12d left" a grey one.
 */
export function expiryBadge(expiry: string | null | undefined, now: Date = new Date()): StatusBadge | null {
  const day = toDay(expiry);
  if (!day) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const days = Math.round((target.getTime() - today.getTime()) / DAY_MS);
  if (days < 0) return { label: 'Expired', variant: 'destructive' };
  if (days <= 30) return { label: days === 1 ? '1 day left' : `${days} days left`, variant: 'warning' };
  return { label: 'Valid', variant: 'success' };
}

const PAYOUT_METHOD: Record<string, string> = {
  ach: 'ACH',
  wire: 'Wire',
  check: 'Check',
  cheque: 'Check',
  stripe: 'Stripe',
  cash: 'Cash',
  zelle: 'Zelle',
  paypal: 'PayPal',
  venmo: 'Venmo',
  other: 'Other',
};

/** How a partner is paid: "ACH", not "Ach". A dash when none is set. */
export function payoutMethodLabel(method: string | null | undefined): string {
  const key = normalise(method);
  if (!key) return '—';
  return PAYOUT_METHOD[key] ?? sentenceCase(key);
}

const EXPENSE_SOURCE: Record<string, string> = {
  ai_receipt: 'AI receipt',
  maintenance: 'Maintenance',
  work_orders: 'Work order',
  damage: 'Damage claim',
  margin_manual: 'Manual',
  recurring: 'Recurring',
};

/** Where an expense came from (Margin → Expenses and Review). */
export function expenseSourceLabel(source: string | null | undefined): string {
  const key = normalise(source);
  if (!key) return 'Manual';
  return EXPENSE_SOURCE[key] ?? sentenceCase(key);
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The house day format, "MMM d, yyyy". A date-only value ("2026-07-23") is read as that calendar day:
 * `new Date("2026-07-23")` is midnight UTC, which is the day before in the Americas.
 */
export function formatDay(value: string | Date | null | undefined, fallback = '—'): string {
  if (value == null || value === '') return fallback;
  const date = value instanceof Date ? value : DATE_ONLY.test(value) ? parseISO(value) : new Date(value);
  return isValid(date) ? format(date, 'MMM d, yyyy') : fallback;
}

const toDay = (value: string | Date | null | undefined): Date | null => {
  if (value == null || value === '') return null;
  const date = value instanceof Date ? value : DATE_ONLY.test(value) ? parseISO(value) : new Date(value);
  return isValid(date) ? date : null;
};

/**
 * The house range format (DESIGN_SYSTEM.md, Dates), with an en dash:
 * "Nov 8 – 15, 2026", "Nov 28 – Dec 5, 2026", "Dec 28, 2026 – Jan 3, 2027"; one day is "Nov 8, 2026".
 * A missing end reads as the start day; a missing start returns the fallback.
 */
export function formatDayRange(
  from: string | Date | null | undefined,
  to: string | Date | null | undefined,
  fallback = '—',
): string {
  const start = toDay(from);
  if (!start) return fallback;
  const end = toDay(to) ?? start;
  const [a, b] = start.getTime() <= end.getTime() ? [start, end] : [end, start];
  if (format(a, 'yyyy-MM-dd') === format(b, 'yyyy-MM-dd')) return format(a, 'MMM d, yyyy');
  if (a.getFullYear() !== b.getFullYear()) return `${format(a, 'MMM d, yyyy')} – ${format(b, 'MMM d, yyyy')}`;
  if (a.getMonth() !== b.getMonth()) return `${format(a, 'MMM d')} – ${format(b, 'MMM d, yyyy')}`;
  return `${format(a, 'MMM d')} – ${format(b, 'd, yyyy')}`;
}
