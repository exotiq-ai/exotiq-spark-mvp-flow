// One rule for "is this payment late?", used by the Payments tab totals, its filter and the badge on
// every row, so the three can never disagree.
//
//  - A hold on the renter's card, or a paid balance, is never overdue.
//  - Booking-site (marketplace) bookings carry their own payment deadline: overdue once it passes.
//  - Every other booking is overdue once pickup has passed with no deposit in.

export type PaymentDueStatus = 'hold_active' | 'paid' | 'overdue' | 'deposit_paid' | 'pending';

export interface PaymentDueInput {
  start_date: string;
  isMarketplace: boolean;
  payment_due_at?: string | null;
  depositPaid: boolean;
  balancePaid: boolean;
  hasActiveHold: boolean;
}

export function isPaymentOverdue(b: PaymentDueInput, now: Date = new Date()): boolean {
  if (b.hasActiveHold || b.balancePaid) return false;
  if (b.isMarketplace && b.payment_due_at) return new Date(b.payment_due_at) < now;
  return new Date(b.start_date) < now && !b.depositPaid;
}

export function getPaymentDueStatus(b: PaymentDueInput, now: Date = new Date()): PaymentDueStatus {
  if (b.hasActiveHold) return 'hold_active';
  if (b.balancePaid) return 'paid';
  if (isPaymentOverdue(b, now)) return 'overdue';
  if (b.depositPaid) return 'deposit_paid';
  return 'pending';
}

/** The moment the payment is (or was) expected: the link deadline for marketplace, otherwise pickup. */
export function paymentDueReference(b: PaymentDueInput): number {
  const ref = b.isMarketplace && b.payment_due_at ? b.payment_due_at : b.start_date;
  const t = new Date(ref).getTime();
  return Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
}

/** Overdue first (longest overdue on top), then everything else by what falls due soonest. */
export function sortOutstandingPayments<T extends PaymentDueInput>(rows: T[], now: Date = new Date()): T[] {
  return [...rows].sort((a, b) => {
    const aOver = isPaymentOverdue(a, now);
    const bOver = isPaymentOverdue(b, now);
    if (aOver !== bOver) return aOver ? -1 : 1;
    return paymentDueReference(a) - paymentDueReference(b);
  });
}

/** The Payments list filter. The three summary figures above the list are its controls. */
export type PaymentDueFilter = 'all' | 'overdue' | 'not_due';

/** The list heading names what is listed, so the active filter is stated once, in words. */
export const PAYMENT_FILTER_HEADING: Record<PaymentDueFilter, string> = {
  all: 'Outstanding payments',
  overdue: 'Overdue payments',
  not_due: 'Payments not yet due',
};

/** What pressing a summary figure does, for assistive tech. */
export const PAYMENT_FILTER_ACTION: Record<PaymentDueFilter, string> = {
  all: 'Show all outstanding payments',
  overdue: 'Show only overdue payments',
  not_due: 'Show only payments not yet due',
};

export interface LapsedInput {
  isMarketplace?: boolean | null;
  status?: string | null;
  balancePaid?: boolean | null;
}

/** A marketplace booking whose payment window ran out before the renter paid. */
export function isPaymentWindowLapsed(b: LapsedInput): boolean {
  return !!b.isMarketplace && b.status === 'payment_expired' && !b.balancePaid;
}

/**
 * The outstanding list with the lapsed bookings gathered at the end, so the list can say "payment
 * window lapsed" once above them instead of under each one. Order inside each group is kept.
 */
export function groupLapsedPayments<T extends LapsedInput>(rows: readonly T[]): {
  ordered: T[];
  /** Index in `ordered` of the first lapsed booking, or -1. */
  firstLapsedIndex: number;
  lapsedCount: number;
} {
  const open: T[] = [];
  const lapsed: T[] = [];
  for (const r of rows) (isPaymentWindowLapsed(r) ? lapsed : open).push(r);
  return {
    ordered: [...open, ...lapsed],
    firstLapsedIndex: lapsed.length > 0 ? open.length : -1,
    lapsedCount: lapsed.length,
  };
}
