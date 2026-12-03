import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { marginSummary } from '@/lib/marginSummary';
import { MarginOverview } from '@/components/margin/MarginOverview';
import { InsightCard } from '@/components/motoriq/InsightCard';
import type { Insight } from '@/lib/motoriq/types';

// Council round 1, area B: what the operator actually sees for the findings that showed wrong money or a wrong
// state on screen (Vault invented balances, Exotiq fee rows, Margin loss badged green).

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
  },
}));
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
vi.mock('@/hooks/useMoney', () => ({
  useMoney: () => ({ money: (n: number | string | null | undefined) => `$${Number(n ?? 0).toLocaleString('en-US')}` }),
}));
vi.mock('@/hooks/useModuleNavigation', () => ({
  useModuleNavigation: () => ({ goToPayments: vi.fn(), goToBookingDetails: vi.fn() }),
}));
vi.mock('@/components/dialogs/PaymentExportDialog', () => ({ PaymentExportDialog: () => null }));
// Round 15 (opus-B R14-1): what is owed is read from the fleet rows (the one rule Home uses), not the function.
vi.mock('@/hooks/useLocationFilteredFleet', () => ({
  useLocationFilteredFleet: () => ({ bookings: [], payments: [], vehicles: [], loading: false, error: null }),
}));

const booking = {
  customer_name: 'Avery Example',
  customer_email: null,
  vehicle_id: 'v1',
  vehicles: { name: 'Demo S8', make: 'Audi', model: 'S8' },
};
const history = {
  stripe_payments: [],
  local_total: 2,
  local_payments: [
    {
      id: 'p-rental',
      amount: 2,
      payment_type: 'rental',
      payment_method: 'card',
      payment_status: 'completed',
      transaction_date: '2026-11-13T10:00:00Z',
      created_at: '2026-11-13T10:00:00Z',
      notes: null,
      bookings: booking,
    },
    {
      id: 'p-fee',
      amount: 7,
      payment_type: 'fee',
      payment_method: 'card',
      payment_status: 'completed',
      transaction_date: '2026-11-13T10:00:00Z',
      created_at: '2026-11-13T10:00:00Z',
      notes: null,
      bookings: booking,
    },
  ],
};
// The function's own balance_due / outstanding are no longer read; only total_collected is.
const summary = { total_collected: 1322408 };

const mockBackend = (balance: Record<string, unknown>, historyResult: { data: unknown; error: unknown } = { data: history, error: null }) => {
  invoke.mockImplementation(async (name: string) =>
    name === 'stripe-payment-history' ? historyResult : { data: { balance, payouts: [], summary }, error: null },
  );
};

const renderPayments = async () => {
  const { PaymentsSection } = await import('@/components/dashboard/PaymentsSection');
  render(<PaymentsSection />);
};

describe('Vault → Payments', () => {
  beforeEach(() => invoke.mockReset());

  it('shows "Stripe balance unavailable" with a retry instead of an estimated balance', async () => {
    // What the older backend sent when Stripe failed: 85% / 10% of total collected.
    mockBackend({ available: 1124047, pending: 132241, currency: 'USD', using_fallback: true });
    await renderPayments();
    await waitFor(() => expect(screen.getAllByText('Stripe balance unavailable')).toHaveLength(2));
    expect(screen.queryByText('$1,124,047')).not.toBeInTheDocument();
    expect(screen.queryByText('$132,241')).not.toBeInTheDocument();
    expect(screen.queryByText('Ready for payout')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('shows the real balance when Stripe answered', async () => {
    mockBackend({ available: 500, pending: 40, currency: 'USD', unavailable: false, connected_account: true });
    await renderPayments();
    await waitFor(() => expect(screen.getByText('$500')).toBeInTheDocument());
    expect(screen.getByText('$40')).toBeInTheDocument();
    expect(screen.queryByText('Stripe balance unavailable')).not.toBeInTheDocument();
  });

  it('labels the Exotiq charge as not the operator revenue, without hiding it', async () => {
    mockBackend({ available: 0, pending: 0 });
    await renderPayments();
    await waitFor(() => expect(screen.getByText(/Exotiq charge, not your revenue/)).toBeInTheDocument());
    // Round 5: the facts are the shared InlineList (its dots are drawn by CSS, so none opens a wrapped line).
    expect(screen.getAllByText('Audi S8').some((el) => el.closest('[data-inline-list]')?.textContent === 'Audi S8Rental')).toBe(true);
    expect(screen.getByText('$7')).toBeInTheDocument();
  });

  it('shows an error with a retry, not "No payments found", when the history fails to load', async () => {
    mockBackend({ available: 0, pending: 0 }, { data: null, error: { message: 'Edge Function returned a non-2xx status code' } });
    await renderPayments();
    await waitFor(() => expect(screen.getByText('The payment history could not be loaded')).toBeInTheDocument());
    expect(screen.queryByText('No payments found')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('Margin summary tiles', () => {
  const loss = marginSummary({
    bookings: [],
    payments: [],
    expenses: [{ vehicle_id: 'v1', amount: 120 }],
    payouts: [],
    pendingPayouts: [{ status: 'pending', net_to_partner: 26072.8 }],
  });

  it('the summary badges a loss as a loss, in red, never as a green 0.0%', () => {
    const { container } = render(<MarginOverview loading={false} summary={loss} />);
    expect(screen.getByText('Loss')).toBeInTheDocument();
    expect(screen.queryByText('0.0%')).not.toBeInTheDocument();
    expect(container.querySelector('.text-destructive-text.tabular-nums')?.textContent).toContain('120');
    // The all-time pending payouts are not part of the net, and (round 4) not printed a third time here: the
    // attention strip and the Payouts tab state them.
    expect(screen.queryByText(/pending, all periods/)).not.toBeInTheDocument();
    expect(container.textContent).not.toContain('26,192');
  });

  it('the desktop tiles agree with the phone hero', () => {
    render(<MarginOverview loading={false} summary={loss} />);
    expect(screen.getByText('Loss')).toBeInTheDocument();
    // Round 5: with no bookings the Margin hint is the formula; the empty period is said by "No activity".
    expect(screen.getByText('Operator net ÷ gross booked')).toBeInTheDocument();
  });

  it('an empty period is "No activity", not a loss', () => {
    const empty = marginSummary({
      bookings: [],
      payments: [],
      expenses: [],
      payouts: [],
      pendingPayouts: [{ status: 'pending', net_to_partner: 500 }],
    });
    render(<MarginOverview loading={false} summary={empty} />);
    expect(screen.getByText('No activity')).toBeInTheDocument();
    expect(screen.queryByText('Loss')).not.toBeInTheDocument();
  });
});

describe('MotorIQ insight card', () => {
  it('is a flat row: no icon disc, the kind as a word beside its confidence (round 4)', () => {
    const insight: Insight = {
      id: 'pace-exotic|miami',
      kind: 'pace',
      priority: 60,
      headline: 'Nothing is booked yet for your exotics in Miami in the next 7 days',
      body: 'That is 6 cars.',
      metrics: [{ label: 'Booked now', value: '0%' }],
      provenance: [{ source: 'your bookings, last 60 days', n: 45, asOf: '2026-12-02' }],
      confidence: 'high',
      actions: [{ kind: 'open-pricing', label: 'Review rates' }],
      speakable: '',
    };
    render(<InsightCard insight={insight} onAction={() => undefined} />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText(/Booking pace/)).toHaveTextContent('Booking pace · High confidence');
    expect(screen.getByText(/Where this comes from/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: insight.headline })).toBeInTheDocument();
  });
});
