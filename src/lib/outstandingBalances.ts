// One rule for "what is the operator still owed", used by Home's "N balances outstanding" row and by
// Bookings → Payments (its summary row and its list), so the two screens one tap apart always agree.
//
//  - Which bookings: ones the operator has taken on and not closed — pending, awaiting payment,
//    confirmed, and active (the car is out). Requests not yet approved, completed rentals (often logged
//    or imported without their payments) and cancelled / declined / refunded bookings are not counted.
//  - How much: the operator's rental total (`total_value`) less the operator's completed payments.
//    Exotiq's charge on a marketplace booking (platform fee, protection; payment rows of type
//    `fee` / `extension_fees`) is Exotiq's money, never the operator's (src/lib/paymentLegs.ts).
//  - A marketplace booking whose card was charged (either leg, or paid_at) owes nothing here.
//  - A marketplace booking whose payment window lapsed (`payment_expired`) is not owed: the renter can no
//    longer pay. It is returned apart (`lapsed`) so Payments can offer to re-approve it, never in the totals.

import { isPaidOrCaptured } from '@/lib/bookingPaymentState';
import { isExotiqFeePayment } from '@/lib/paymentLegs';
import { sortOutstandingPayments } from '@/lib/paymentDueStatus';

/** Bookings the operator may still be owed money on. */
export const OWED_STATUSES = ['pending', 'pending_payment', 'confirmed', 'active'] as const;

/**
 * Which bookings the fleet loads, as a PostgREST `or` filter for supabase-js `.or()`: every booking that ended
 * on or after `windowStart`, and every booking in an owed status whatever its end date, so an unpaid booking
 * never drops out of what is owed just because it ended long ago. One filter in one query, so a booking that
 * matches both halves is returned once.
 */
export const bookingsInViewFilter = (windowStart: string): string =>
  `end_date.gte.${windowStart},status.in.(${OWED_STATUSES.join(',')})`;

export interface BalanceBookingInput {
  id: string;
  status: string | null;
  start_date: string;
  total_value?: number | string | null;
  booking_source?: string | null;
  payment_due_at?: string | null;
  operator_payment_intent_id?: string | null;
  exotiq_payment_intent_id?: string | null;
  paid_at?: string | null;
}

export interface BalancePaymentInput {
  booking_id?: string | null;
  amount?: number | string | null;
  payment_status?: string | null;
  payment_type?: string | null;
  hold_status?: string | null;
  stripe_payment_intent_id?: string | null;
}

export interface BookingBalance<P extends BalancePaymentInput = BalancePaymentInput> {
  isMarketplace: boolean;
  /** The operator's rental total. */
  totalDue: number;
  /** The operator's completed payments (Exotiq's charge left out). */
  totalPaid: number;
  /** What is still owed to the operator; 0 once paid or captured. */
  amountDue: number;
  depositPaid: boolean;
  balancePaid: boolean;
  /** An authorised card hold, if one is open. */
  activeHold: P | undefined;
  hasActiveHold: boolean;
}

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '0'));
  return Number.isFinite(n) ? n : 0;
};

/** The operator's balance on one booking, from that booking's payment rows. */
export function bookingBalance<P extends BalancePaymentInput>(
  booking: BalanceBookingInput,
  bookingPayments: readonly P[],
): BookingBalance<P> {
  const isMarketplace = booking.booking_source === 'marketplace';
  const totalDue = num(booking.total_value);
  const totalPaid = bookingPayments
    .filter((p) => p.payment_status === 'completed' && !isExotiqFeePayment(p))
    .reduce((sum, p) => sum + num(p.amount), 0);
  // Marketplace: a captured charge is authoritative over the ledger (a late webhook mirror must not
  // make a paid booking look unpaid).
  const captured = isMarketplace && isPaidOrCaptured(booking);
  const balancePaid = captured || totalPaid >= totalDue - 0.01;
  const activeHold = bookingPayments.find((p) => p.hold_status === 'authorized' && !!p.stripe_payment_intent_id);
  return {
    isMarketplace,
    totalDue,
    totalPaid,
    amountDue: balancePaid ? 0 : Math.max(0, totalDue - totalPaid),
    depositPaid: bookingPayments.some((p) => p.payment_type === 'deposit' && p.payment_status === 'completed'),
    balancePaid,
    activeHold,
    hasActiveHold: !!activeHold,
  };
}

export type BalanceRow<B, P extends BalancePaymentInput = BalancePaymentInput> = B & BookingBalance<P>;

export interface OutstandingBalances<B, P extends BalancePaymentInput = BalancePaymentInput> {
  /** Bookings that still owe the operator, overdue first, then by what falls due soonest. */
  owed: BalanceRow<B, P>[];
  /** Σ amountDue over `owed`. */
  total: number;
  /** Marketplace bookings whose payment window lapsed unpaid: not owed, listed apart. */
  lapsed: BalanceRow<B, P>[];
}

const isOwedStatus = (s: string | null | undefined) => (OWED_STATUSES as readonly string[]).includes(String(s ?? ''));

/** The outstanding list and total for a set of bookings and their payment rows. */
export function outstandingBalances<B extends BalanceBookingInput, P extends BalancePaymentInput>(
  bookings: readonly B[],
  payments: readonly P[],
  now: Date = new Date(),
): OutstandingBalances<B, P> {
  const byBooking = new Map<string, P[]>();
  for (const p of payments) {
    if (!p.booking_id) continue;
    const list = byBooking.get(p.booking_id);
    if (list) list.push(p);
    else byBooking.set(p.booking_id, [p]);
  }
  const owed: BalanceRow<B, P>[] = [];
  const lapsed: BalanceRow<B, P>[] = [];
  for (const b of bookings) {
    const lapsedWindow = b.status === 'payment_expired' && b.booking_source === 'marketplace';
    if (!isOwedStatus(b.status) && !lapsedWindow) continue;
    const row = { ...b, ...bookingBalance(b, byBooking.get(b.id) ?? []) };
    if (row.balancePaid) continue;
    (lapsedWindow ? lapsed : owed).push(row);
  }
  const sorted = sortOutstandingPayments(owed, now);
  return {
    owed: sorted,
    total: sorted.reduce((sum, r) => sum + r.amountDue, 0),
    lapsed: sortOutstandingPayments(lapsed, now),
  };
}
