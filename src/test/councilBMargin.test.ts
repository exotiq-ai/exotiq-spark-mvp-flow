import { describe, expect, it } from 'vitest';
import { marginHealth, marginSummary, sumPartnerPayouts, sumPendingPayouts } from '@/lib/marginSummary';

// Council round 1 (Margin): "This month" showed $0 gross, 0 bookings and Operator Net −$26,072.80, because every
// pending partner payout ever created was subtracted from the period. On the phone the same loss carried a green
// up-arrow, because the phone hero judged health by margin % (0 when gross is 0) instead of by the net.

const booking = (total: number, fee = 0, status = 'confirmed') => ({
  total_value: total,
  platform_fee_amount: fee,
  status,
});
const payout = (net: number, status = 'pending') => ({ net_to_partner: net, status });

describe('margin summary: operator net for a period', () => {
  it('does not subtract pending payouts from other periods', () => {
    const s = marginSummary({
      bookings: [],
      payments: [],
      expenses: [],
      payouts: [],
      pendingPayouts: [payout(20000), payout(6072.8, 'scheduled')],
    });
    expect(s.gross).toBe(0);
    expect(s.periodPayouts).toBe(0);
    expect(s.operatorNet).toBe(0);
    expect(s.pendingPayoutsAllTime).toBe(26072.8);
    expect(s.pendingPayoutCount).toBe(2);
    expect(s.health.label).toBe('No activity');
  });

  it('subtracts the payouts created in the period, paid or pending, but not voided ones', () => {
    const s = marginSummary({
      bookings: [booking(1000, 100), booking(500, 0, 'cancelled')],
      payments: [],
      expenses: [{ vehicle_id: 'v1', amount: 150, reimbursed_amount: 50 }, { vehicle_id: null, amount: 999 }],
      payouts: [payout(200, 'paid'), payout(100, 'pending'), payout(400, 'voided')],
      pendingPayouts: [payout(100, 'pending'), payout(5000, 'pending')],
    });
    expect(s.gross).toBe(1000);
    expect(s.fees).toBe(100);
    expect(s.vehicleExpenses).toBe(100);
    expect(s.periodPayouts).toBe(300);
    expect(s.operatorNet).toBe(500);
    expect(s.marginPct).toBe(50);
    expect(s.bookingCount).toBe(1);
    expect(s.pendingPayoutsAllTime).toBe(5100);
  });

  it('keeps collected, refunds and outstanding as before', () => {
    const s = marginSummary({
      bookings: [booking(1000)],
      payments: [
        { amount: 400, payment_type: 'rental', payment_status: 'completed' },
        { amount: 100, payment_type: 'rental', payment_status: 'pending' },
        { amount: -50, payment_type: 'refund', payment_status: 'completed' },
      ],
      expenses: [],
      payouts: [],
      pendingPayouts: [],
    });
    expect(s.collected).toBe(400);
    expect(s.refunds).toBe(50);
    expect(s.outstanding).toBe(550);
  });

  it('sums payouts the same way the tiles do', () => {
    const rows = [payout(10, 'paid'), payout(20, 'pending'), payout(30, 'scheduled'), payout(40, 'voided'), payout(50, 'cancelled')];
    expect(sumPartnerPayouts(rows)).toBe(60);
    expect(sumPendingPayouts(rows)).toBe(50);
  });
});

describe('margin health: one rule for the phone hero and the desktop tile', () => {
  it('a negative net is a loss, whatever the margin %', () => {
    expect(marginHealth(-26072.8, 0)).toEqual({ label: 'Loss', tone: 'destructive', positive: false, marginPct: null });
    expect(marginHealth(-10, 1000)).toMatchObject({ label: 'Loss', tone: 'destructive', positive: false, marginPct: -1 });
  });

  it('no gross and no net is "No activity", not a 0.0% gain', () => {
    expect(marginHealth(0, 0)).toEqual({ label: 'No activity', tone: 'neutral', positive: true, marginPct: null });
  });

  it('grades a positive margin', () => {
    expect(marginHealth(300, 1000)).toMatchObject({ label: 'Healthy', tone: 'success', positive: true, marginPct: 30 });
    expect(marginHealth(100, 1000)).toMatchObject({ label: 'Steady', tone: 'neutral', marginPct: 10 });
    expect(marginHealth(50, 1000)).toMatchObject({ label: 'Tight', tone: 'warning', marginPct: 5 });
    expect(marginHealth(0, 1000)).toMatchObject({ label: 'Break-even', tone: 'neutral', positive: true, marginPct: 0 });
  });
});
