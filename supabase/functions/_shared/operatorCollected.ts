// Pure rules for stripe-get-balance (Vault → Payments). Kept free of Deno and network imports so vitest can test
// them (src/test/councilBVaultPayments.test.ts).

// Marketplace bookings are paid in two charges. The Exotiq charge is recorded on the booking as a payment row of
// type "fee" / "extension_fees"; it is Exotiq's revenue, never the operator's. Mirrors src/lib/paymentLegs.ts.
export const EXOTIQ_FEE_PAYMENT_TYPES: ReadonlySet<string> = new Set(["fee", "extension_fees"]);

type CollectedRow = { amount?: number | string | null; payment_type?: string | null };

/** Total of the operator's own completed payments: every row except the Exotiq charge. */
export function sumOperatorCollected(rows: readonly CollectedRow[] | null | undefined): number {
  let cents = 0;
  for (const row of rows ?? []) {
    if (EXOTIQ_FEE_PAYMENT_TYPES.has(String(row?.payment_type ?? ""))) continue;
    const amount = Number(row?.amount ?? 0);
    if (Number.isFinite(amount)) cents += Math.round(amount * 100);
  }
  return cents / 100;
}

/** What the operator was paid per booking (the Exotiq charge is not a payment to the operator). */
export function operatorPaidByBooking(
  rows: readonly (CollectedRow & { booking_id?: string | null })[] | null | undefined,
): Map<string, number> {
  const cents = new Map<string, number>();
  for (const row of rows ?? []) {
    if (!row?.booking_id) continue;
    if (EXOTIQ_FEE_PAYMENT_TYPES.has(String(row.payment_type ?? ""))) continue;
    const amount = Number(row.amount ?? 0);
    if (!Number.isFinite(amount)) continue;
    cents.set(row.booking_id, (cents.get(row.booking_id) ?? 0) + Math.round(amount * 100));
  }
  const paid = new Map<string, number>();
  for (const [id, c] of cents) paid.set(id, c / 100);
  return paid;
}

export interface StripeBalancePayload {
  available: number | null;
  pending: number | null;
  currency: "USD";
  /** True when Stripe could not be read. The amounts are then null: a balance is never estimated. */
  unavailable: boolean;
  /** Always false. Kept so older clients that read it keep working; the estimate it flagged was removed. */
  using_fallback: false;
  connected_account: boolean;
}

export function stripeBalancePayload(input: {
  available: number;
  pending: number;
  stripeError: string | null;
  connected: boolean;
}): StripeBalancePayload {
  const unavailable = !!input.stripeError;
  return {
    available: unavailable ? null : input.available,
    pending: unavailable ? null : input.pending,
    currency: "USD",
    unavailable,
    using_fallback: false,
    connected_account: input.connected,
  };
}
