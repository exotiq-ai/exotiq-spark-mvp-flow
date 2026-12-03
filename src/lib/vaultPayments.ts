// Vault → Payments display rules (tested in src/test/councilBVaultPayments.test.ts).
import { isExotiqFeePayment } from '@/lib/paymentLegs';

export interface StripeBalanceResponse {
  available?: number | null;
  pending?: number | null;
  currency?: string;
  unavailable?: boolean;
  /** Sent by older versions of stripe-get-balance together with estimated amounts. Never show those. */
  using_fallback?: boolean;
  connected_account?: boolean;
}

export interface StripeBalanceRead {
  available: number | null;
  pending: number | null;
  unavailable: boolean;
  connected: boolean;
}

/** The Stripe balance to show, or `unavailable` when it could not be read. A balance is never estimated. */
export function readStripeBalance(balance: StripeBalanceResponse | null | undefined): StripeBalanceRead {
  const connected = balance?.connected_account !== false;
  const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const unavailable =
    !balance ||
    balance.unavailable === true ||
    balance.using_fallback === true ||
    !isNumber(balance.available) ||
    !isNumber(balance.pending);
  if (unavailable) return { available: null, pending: null, unavailable: true, connected };
  return { available: balance.available as number, pending: balance.pending as number, unavailable: false, connected };
}

const TYPE_LABELS: Record<string, string> = {
  rental: 'Rental',
  balance: 'Balance',
  deposit: 'Deposit',
  extension_rental: 'Extension rental',
  refund: 'Refund',
  damage: 'Damage',
};

/** A readable name for a payment row. The Exotiq charge is named as such: it is not the operator's revenue. */
export function paymentTypeLabel(paymentType: string | null | undefined): { label: string; exotiqFee: boolean } {
  const type = String(paymentType ?? '').trim();
  if (isExotiqFeePayment({ payment_type: type })) {
    return {
      label:
        type === 'extension_fees'
          ? 'Exotiq charge on the extension, not your revenue'
          : 'Exotiq charge, not your revenue',
      exotiqFee: true,
    };
  }
  if (!type) return { label: 'Payment', exotiqFee: false };
  const known = TYPE_LABELS[type];
  if (known) return { label: known, exotiqFee: false };
  const words = type.replace(/_/g, ' ');
  return { label: words.charAt(0).toUpperCase() + words.slice(1), exotiqFee: false };
}

export type PaymentStatusBadgeVariant = "success" | "warning" | "destructive" | "neutral";

const PAYMENT_STATUS_BADGES: Record<string, { label: string; variant: PaymentStatusBadgeVariant }> = {
  completed: { label: "Completed", variant: "success" },
  succeeded: { label: "Paid", variant: "success" },
  pending: { label: "Pending", variant: "warning" },
  processing: { label: "Processing", variant: "warning" },
  failed: { label: "Failed", variant: "destructive" },
  canceled: { label: "Cancelled", variant: "neutral" },
  cancelled: { label: "Cancelled", variant: "neutral" },
  refunded: { label: "Refunded", variant: "neutral" },
};

/** The word and colour for a payment row's status. A stored key is never shown as it is. */
export function paymentStatusBadge(status: string | null | undefined): { label: string; variant: PaymentStatusBadgeVariant } {
  const key = (status ?? "").trim().toLowerCase();
  if (!key) return PAYMENT_STATUS_BADGES.pending;
  const known = PAYMENT_STATUS_BADGES[key];
  if (known) return known;
  const words = key.replace(/[_-]+/g, " ");
  return { label: words.charAt(0).toUpperCase() + words.slice(1), variant: "neutral" };
}

// ── Money owed: two honest counts (round 3) ──────────────────────────────────────────────────────────────
// Pulse said "Unpaid payments 13" while Vault said "Balance due · 54 open bookings". They count different
// things, so they keep different names:
//   • Vault "Balance due" — open bookings whose total is more than what has been paid against them
//     (computed by stripe-get-balance from bookings and completed payments).
//   • Pulse "Unpaid payment requests" — payment rows that were requested (pending / overdue) and not yet
//     paid. Many open bookings never get a payment row until the renter pays, so this is the smaller number.
// The Exotiq charge (fee / extension_fees rows) is Exotiq's revenue (src/lib/paymentLegs.ts): the operator
// does not collect it, so it is never counted as money owed to the operator.

const UNPAID_REQUEST_STATUSES: ReadonlySet<string> = new Set(['pending', 'overdue']);

interface PaymentRequestLike {
  payment_status?: string | null;
  payment_type?: string | null;
}

/** Payment rows the operator has asked for and not been paid: pending or overdue, never an Exotiq charge. */
export function unpaidPaymentRequests<T extends PaymentRequestLike>(payments: readonly T[] | null | undefined): T[] {
  return (payments ?? []).filter(
    (p) =>
      UNPAID_REQUEST_STATUSES.has(String(p.payment_status ?? '').trim().toLowerCase()) &&
      !isExotiqFeePayment({ payment_type: p.payment_type ?? null }),
  );
}

/**
 * The Payment history filter. "requests" is the list Pulse's "Unpaid payment requests" row counts (the same
 * unpaidPaymentRequests rule), so following that row lands on those rows, not on every payment.
 */
export const PAYMENT_HISTORY_FILTERS = ['all', 'requests', 'completed', 'pending', 'failed'] as const;
export type PaymentHistoryFilter = (typeof PAYMENT_HISTORY_FILTERS)[number];

/** The filter named in the address (`?filter=requests`), or "all". */
export function paymentHistoryFilterFromUrl(value: string | null | undefined): PaymentHistoryFilter {
  return (PAYMENT_HISTORY_FILTERS as readonly string[]).includes(String(value ?? '')) ? (value as PaymentHistoryFilter) : 'all';
}

export function filterPaymentHistory<T extends PaymentRequestLike>(rows: readonly T[], filter: PaymentHistoryFilter): T[] {
  if (filter === 'all') return [...rows];
  if (filter === 'requests') return unpaidPaymentRequests(rows);
  return rows.filter((p) => String(p.payment_status ?? '').trim().toLowerCase() === filter);
}

/**
 * The line under an open booking's amount owed in "Awaiting payment": "of $5,000" only when part is already
 * paid, else "Nothing paid yet". "$112,020 of $112,020" said the same figure twice (round 5, opus-B R5-8).
 */
export function owedOfTotalLine(
  amountDue: number,
  totalValue: number,
  money: (n: number) => string,
): string {
  const due = Number.isFinite(amountDue) ? amountDue : 0;
  const total = Number.isFinite(totalValue) ? totalValue : 0;
  return total - due > 0.005 ? `of ${money(total)}` : 'Nothing paid yet';
}
