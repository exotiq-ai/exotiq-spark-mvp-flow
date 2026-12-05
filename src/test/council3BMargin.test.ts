import { describe, expect, it } from 'vitest';
import {
  PAYOUT_PAGE_SIZE,
  defaultPayoutStatusFilter,
  marginNothingToChart,
  marginSummary,
} from '@/lib/marginSummary';

// Council round 2 (Margin): the empty-period collapse of the five chart cards never fired when the
// period held only bookings that do not count for revenue (cancelled, quotes). The summary said
// "0 bookings" above five "No activity" boxes. The collapse now reads the summary's own counts.

const summarise = (bookings: { total_value: number; status: string }[], expenseCount = 0) => {
  const expenses = Array.from({ length: expenseCount }, () => ({ vehicle_id: 'v1', amount: 100 }));
  return {
    summary: marginSummary({ bookings, payments: [], expenses, payouts: [], pendingPayouts: [] }),
    expenseCount,
  };
};

describe('Margin charts collapse on the summary counts', () => {
  it('collapses an empty period', () => {
    const { summary, expenseCount } = summarise([]);
    expect(marginNothingToChart(summary, expenseCount)).toBe(true);
  });

  it('collapses when every booking in the period is cancelled', () => {
    const { summary, expenseCount } = summarise([
      { total_value: 1200, status: 'cancelled' },
      { total_value: 800, status: 'cancelled' },
    ]);
    expect(summary.bookingCount).toBe(0);
    expect(summary.gross).toBe(0);
    expect(marginNothingToChart(summary, expenseCount)).toBe(true);
  });

  it('collapses when the period holds only quotes, declined and pending requests', () => {
    const { summary, expenseCount } = summarise([
      { total_value: 500, status: 'pending' },
      { total_value: 500, status: 'declined' },
      { total_value: 500, status: 'quote' },
    ]);
    expect(marginNothingToChart(summary, expenseCount)).toBe(true);
  });

  it('keeps the charts when one booking counts for revenue', () => {
    const { summary, expenseCount } = summarise([
      { total_value: 1200, status: 'cancelled' },
      { total_value: 900, status: 'completed' },
    ]);
    expect(marginNothingToChart(summary, expenseCount)).toBe(false);
  });

  it('keeps the charts when there are expenses but no revenue', () => {
    const { summary, expenseCount } = summarise([{ total_value: 1200, status: 'cancelled' }], 2);
    expect(marginNothingToChart(summary, expenseCount)).toBe(false);
  });
});

describe('Partner payouts list', () => {
  it('opens on Pending when any payout is pending', () => {
    expect(defaultPayoutStatusFilter([{ status: 'paid' }, { status: 'pending' }, { status: 'voided' }])).toBe('pending');
  });
  it('opens on all statuses when nothing is pending', () => {
    expect(defaultPayoutStatusFilter([{ status: 'paid' }, { status: 'voided' }])).toBe('all');
    expect(defaultPayoutStatusFilter([])).toBe('all');
  });
  it('pages at 25', () => {
    expect(PAYOUT_PAGE_SIZE).toBe(25);
  });
});
