import { describe, expect, it } from 'vitest';
import { EXOTIQ_FEE_PAYMENT_TYPES } from '@/lib/paymentLegs';
import { paymentTypeLabel, readStripeBalance } from '@/lib/vaultPayments';
import {
  EXOTIQ_FEE_PAYMENT_TYPES as SHARED_FEE_TYPES,
  operatorPaidByBooking,
  stripeBalancePayload,
  sumOperatorCollected,
} from '../../supabase/functions/_shared/operatorCollected.ts';

// Council round 1 (Vault → Payments): the balance tiles showed 85% / 10% of "Total Collected" whenever the Stripe
// call failed, and "Total Collected" counted the Exotiq charge of marketplace bookings as the operator's money.

describe('stripe-get-balance: what the operator collected', () => {
  it('uses the same Exotiq fee types as the app', () => {
    expect([...SHARED_FEE_TYPES].sort()).toEqual([...EXOTIQ_FEE_PAYMENT_TYPES].sort());
  });

  it('leaves the Exotiq charge out of the total', () => {
    const rows = [
      { amount: 2, payment_type: 'rental' },
      { amount: 6.61, payment_type: 'fee' },
      { amount: 3, payment_type: 'extension_fees' },
      { amount: 2, payment_type: 'extension_rental' },
      { amount: 5, payment_type: null },
      { amount: null, payment_type: 'rental' },
    ];
    expect(sumOperatorCollected(rows)).toBe(9);
    expect(sumOperatorCollected(null)).toBe(0);
    expect(sumOperatorCollected([])).toBe(0);
  });
});

describe('stripe-get-balance: balance due', () => {
  it('does not count the Exotiq charge as paid towards the booking', () => {
    const paid = operatorPaidByBooking([
      { booking_id: 'b1', amount: 2, payment_type: 'rental' },
      { booking_id: 'b1', amount: 6.61, payment_type: 'fee' },
      { booking_id: 'b2', amount: 100, payment_type: 'rental' },
      { booking_id: 'b2', amount: 50.1, payment_type: 'balance' },
      { booking_id: null, amount: 9, payment_type: 'rental' },
    ]);
    expect(paid.get('b1')).toBe(2);
    expect(paid.get('b2')).toBe(150.1);
    expect(paid.size).toBe(2);
    expect(operatorPaidByBooking(null).size).toBe(0);
  });
});

describe('stripe-get-balance: balance payload', () => {
  it('returns the Stripe figures when the call worked', () => {
    expect(stripeBalancePayload({ available: 120.5, pending: 30, stripeError: null, connected: true })).toEqual({
      available: 120.5,
      pending: 30,
      currency: 'USD',
      unavailable: false,
      using_fallback: false,
      connected_account: true,
    });
  });

  it('never invents a balance when Stripe fails', () => {
    const payload = stripeBalancePayload({ available: 0, pending: 0, stripeError: 'timeout', connected: true });
    expect(payload.available).toBeNull();
    expect(payload.pending).toBeNull();
    expect(payload.unavailable).toBe(true);
    expect(payload.using_fallback).toBe(false);
  });

  it('reports zero, not "unavailable", for a team with no connected account', () => {
    const payload = stripeBalancePayload({ available: 0, pending: 0, stripeError: null, connected: false });
    expect(payload).toMatchObject({ available: 0, pending: 0, unavailable: false, connected_account: false });
  });
});

describe('Vault → Payments: reading the balance', () => {
  it('shows the figures of a healthy response', () => {
    expect(readStripeBalance({ available: 10, pending: 4, connected_account: true })).toEqual({
      available: 10,
      pending: 4,
      unavailable: false,
      connected: true,
    });
  });

  it('treats null balances and the unavailable flag as unavailable', () => {
    expect(readStripeBalance({ available: null, pending: null, unavailable: true }).unavailable).toBe(true);
    expect(readStripeBalance({ available: null, pending: 5 }).unavailable).toBe(true);
  });

  it('does not show the estimated figures an older backend sends with using_fallback', () => {
    const read = readStripeBalance({ available: 1124047, pending: 132241, using_fallback: true });
    expect(read).toMatchObject({ available: null, pending: null, unavailable: true });
  });

  it('is unavailable when the whole request failed', () => {
    expect(readStripeBalance(null)).toMatchObject({ available: null, pending: null, unavailable: true });
    expect(readStripeBalance(undefined).unavailable).toBe(true);
  });
});

describe('Vault → Payments: payment type label', () => {
  it('names the Exotiq charge as not the operator revenue', () => {
    expect(paymentTypeLabel('fee')).toEqual({ label: 'Exotiq charge, not your revenue', exotiqFee: true });
    expect(paymentTypeLabel('extension_fees')).toEqual({
      label: 'Exotiq charge on the extension, not your revenue',
      exotiqFee: true,
    });
  });

  it('gives the operator rows a readable name', () => {
    expect(paymentTypeLabel('rental')).toEqual({ label: 'Rental', exotiqFee: false });
    expect(paymentTypeLabel('extension_rental')).toEqual({ label: 'Extension rental', exotiqFee: false });
    expect(paymentTypeLabel(null)).toEqual({ label: 'Payment', exotiqFee: false });
    expect(paymentTypeLabel('')).toEqual({ label: 'Payment', exotiqFee: false });
  });
});
