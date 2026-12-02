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
