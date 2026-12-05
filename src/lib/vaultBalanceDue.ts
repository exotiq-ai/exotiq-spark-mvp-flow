/**
 * Vault → Payments' "Balance due" figure and its "Awaiting payment" list.
 *
 * They come from the one rule for what the operator is owed (src/lib/outstandingBalances.ts), on the same
 * bookings and payment rows Home's "N balances outstanding" row and Bookings → Payments read, so the three
 * screens give one count and one sum. That rule counts a car that is out (`active`) and leaves out requests
 * not yet approved, marketplace charges already captured and lapsed payment windows; Exotiq's charge (payment
 * rows of type `fee` / `extension_fees`) is never the operator's money (src/lib/paymentLegs.ts).
 * The stripe-get-balance function still supplies the Stripe balance and "Total collected", nothing owed.
 */
import {
  outstandingBalances,
  type BalanceBookingInput,
  type BalancePaymentInput,
} from "@/lib/outstandingBalances";

export interface VaultBalanceBooking extends BalanceBookingInput {
  booking_ref?: string | null;
  customer_name?: string | null;
  customer_email?: string | null;
  vehicle_id?: string | null;
  vehicle_name?: string | null;
  end_date?: string | null;
}

/** One row of "Awaiting payment". */
export interface AwaitingPaymentRow {
  id: string;
  booking_ref: string | null;
  customer_name: string | null;
  customer_email: string | null;
  vehicle_name: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string | null;
  booking_source: string | null;
  payment_due_at: string | null;
  /** What is still owed to the operator. */
  amount_due: number;
  /** The operator's rental total. */
  total_value: number;
}

export interface VaultBalanceDue {
  /** Σ owed, the "Balance due" figure. */
  total: number;
  /** How many bookings owe it. */
  count: number;
  /** Overdue first, then by what falls due soonest (the order of Bookings → Payments). */
  rows: AwaitingPaymentRow[];
}

export function vaultBalanceDue(
  bookings: readonly VaultBalanceBooking[],
  payments: readonly BalancePaymentInput[],
  vehicles: readonly { id: string; name?: string | null }[] = [],
  now: Date = new Date(),
): VaultBalanceDue {
  const { owed, total } = outstandingBalances(bookings, payments, now);
  const vehicleName = (id: string | null | undefined) => (id ? vehicles.find((v) => v.id === id)?.name ?? null : null);
  return {
    total,
    count: owed.length,
    rows: owed.map((b) => ({
      id: b.id,
      booking_ref: b.booking_ref ?? null,
      customer_name: b.customer_name ?? null,
      customer_email: b.customer_email ?? null,
      vehicle_name: b.vehicle_name || vehicleName(b.vehicle_id),
      start_date: b.start_date ?? null,
      end_date: b.end_date ?? null,
      status: b.status ?? null,
      booking_source: b.booking_source ?? null,
      payment_due_at: b.payment_due_at ?? null,
      amount_due: b.amountDue,
      total_value: b.totalDue,
    })),
  };
}
