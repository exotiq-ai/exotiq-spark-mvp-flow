import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { EventImpactOverview } from '@/components/dashboard/EventImpactOverview';
import { MarginOverview } from '@/components/margin/MarginOverview';
import { ATTENTION_ICONS } from '@/components/dashboard/pulse/attentionIcons';
import { marginSummary, showsPeriodSummary, reconcileNote } from '@/lib/marginSummary';
import type { ImpactEvent } from '@/lib/eventImpact';

// Council round 6, area B, rendered: Vault → Payments draws each part as its answer arrives, with the shared
// hairline skeleton; Verification uses the house badges and filter chips; Claims has one filter (its rail);
// the forecast prints plain figures with a tappable evidence word; Margin's empty period is one line.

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
vi.mock('@/components/dialogs/InsuranceUploadDialog', () => ({ InsuranceUploadDialog: () => null }));
vi.mock('@/components/dialogs/DamageReportDialog', () => ({ DamageReportDialog: () => null }));
vi.mock('@/components/dialogs/VehicleDetailsDialog', () => ({ VehicleDetailsDialog: () => null }));
vi.mock('@/components/common/VehicleThumbnail', () => ({ VehicleThumbnail: () => null }));
vi.mock('@/components/comments/EntityCommentThread', () => ({ EntityCommentThread: () => null }));
vi.mock('@/hooks/useRealtimeTable', () => ({ useRealtimeTable: () => undefined }));
vi.mock('@/contexts/FleetContext', () => ({ useFleet: () => ({ refreshDamageClaims: () => undefined }) }));
const fleet = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('@/hooks/useLocationFilteredFleet', () => ({ useLocationFilteredFleet: () => fleet.current }));

const historyPage = {
  stripe_payments: [],
  local_total: 1,
  local_payments: [
    {
      id: 'p1',
      amount: 250,
      payment_type: 'rental',
      payment_method: 'card',
      payment_status: 'completed',
      transaction_date: '2026-11-13T10:00:00Z',
      created_at: '2026-11-13T10:00:00Z',
      notes: null,
      bookings: { customer_name: 'Avery Example', customer_email: null, vehicle_id: 'v1', vehicles: { name: 'Demo', make: 'Audi', model: 'S8' } },
    },
  ],
};
// "Awaiting payment" reads the fleet rows by the shared rule (round 15, opus-B R14-1), not the function's list.
const openBooking = (id: string, total: number) => ({
  id,
  booking_ref: `BK-${id}`,
  customer_name: `Renter ${id}`,
  customer_email: null,
  vehicle_id: 'v1',
  vehicle_name: 'Demo car',
  start_date: '2026-12-05',
  end_date: '2026-12-08',
  status: 'confirmed',
  booking_source: 'direct',
  payment_due_at: null,
  total_value: total,
});
const emptyFleet = { bookings: [], payments: [], vehicles: [], loading: false, error: null };

describe('Vault → Payments loads its parts in parallel (fable-B R5-1, R5-2)', () => {
  beforeEach(() => {
    invoke.mockReset();
    fleet.current = emptyFleet;
  });

  it('asks for both at once and draws the history while the Stripe balance is still on its way', async () => {
    let answerBalance: (v: unknown) => void = () => undefined;
    invoke.mockImplementation((name: string) =>
      name === 'stripe-payment-history'
        ? Promise.resolve({ data: historyPage, error: null })
        : new Promise((resolve) => { answerBalance = resolve; }),
    );
    // The fleet rows are still loading too.
    fleet.current = { ...emptyFleet, loading: true };
    const { PaymentsSection } = await import('@/components/dashboard/PaymentsSection');
    const { rerender } = render(<PaymentsSection />);

    await waitFor(() => expect(screen.getByText('Avery Example')).toBeInTheDocument());
    expect(invoke.mock.calls.map((c) => c[0]).sort()).toEqual(['stripe-get-balance', 'stripe-payment-history']);
    // The rail and "Awaiting payment" are the shared hairline skeleton meanwhile, not stat-card boxes.
    expect(screen.getByRole('status', { name: 'Loading payment totals' })).toBeInTheDocument();
    expect(screen.getByTestId('skeleton-kpi-rail')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading open balances' })).toBeInTheDocument();
    // The history row title is the house row title at 14 px.
    expect(screen.getByText('Avery Example').className).toContain('row-title');
    expect(screen.getByText('Avery Example').className).toContain('text-sm');

    await act(async () => {
      answerBalance({
        data: {
          balance: { available: 500, pending: 40, unavailable: false, connected_account: true },
          payouts: [],
          summary: { total_collected: 900 },
        },
        error: null,
      });
    });
    await waitFor(() => expect(screen.getByLabelText('Payment totals')).toBeInTheDocument());
    expect(screen.queryByRole('status', { name: 'Loading payment totals' })).toBeNull();

    // The fleet rows arrive: one booking unpaid, one with 2,000 of 4,000 paid.
    fleet.current = {
      ...emptyFleet,
      bookings: [openBooking('1', 5000), openBooking('2', 4000)],
      payments: [{ booking_id: '2', amount: 2000, payment_status: 'completed', payment_type: 'rental' }],
    };
    rerender(<PaymentsSection />);
    expect(screen.queryByRole('status', { name: 'Loading open balances' })).toBeNull();
    expect(within(screen.getByTestId('kpi-balance-due')).getByRole('button')).toHaveTextContent('$7,000');
    // "$5,000 of $5,000" said the figure twice; the total shows only when part is paid (opus-B R5-8).
    expect(screen.getByText('Nothing paid yet')).toBeInTheDocument();
    expect(screen.getByText('of $4,000')).toBeInTheDocument();
    expect(screen.queryByText('of $5,000')).toBeNull();
  });

  it('a short search placeholder that is never cut (sonnet-B R5-1, opus-B R5-10)', async () => {
    invoke.mockResolvedValue({ data: null, error: null });
    const { PaymentsSection } = await import('@/components/dashboard/PaymentsSection');
    render(<PaymentsSection />);
    expect(await screen.findByPlaceholderText('Search payments')).toHaveAccessibleName('Search payment history');
  });

  it('a failed history is the shared empty state with Try again, not a hand-built block', async () => {
    invoke.mockImplementation(async (name: string) =>
      name === 'stripe-payment-history'
        ? { data: null, error: { message: 'Edge Function returned a non-2xx status code' } }
        : { data: { balance: {}, payouts: [], summary: { total_collected: 0 } }, error: null },
    );
    const { PaymentsSection } = await import('@/components/dashboard/PaymentsSection');
    render(<PaymentsSection />);
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('heading', { name: 'The payment history could not be loaded' })).toBeInTheDocument();
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    // Round 16 (cards): an empty "Awaiting payment" keeps its card and title, with one muted line under it
    // (src/test/council16C2VaultCards.test.tsx), not a second heading.
    expect(screen.getByText(/^Nothing awaiting payment\. Every open booking is paid up\.$/).tagName).toBe('P');
    expect(screen.queryByRole('heading', { name: 'Nothing awaiting payment' })).toBeNull();
  });
});

describe('Vault → Verification (fable-B R5-2, R5-3, R5-5; opus-B R5-5)', () => {
  const customer = (id: string, over: Record<string, unknown>) => ({
    id,
    full_name: `Customer ${id}`,
    email: `${id}@example.com`,
    phone: null,
    drivers_license: null,
    license_expiry: null,
    insurance_provider: null,
    insurance_policy: null,
    insurance_expiry: null,
    id_verified: false,
    id_document_url: null,
    id_verified_at: null,
    insurance_verified: false,
    insurance_document_url: null,
    insurance_verified_at: null,
    total_bookings: 0,
    identity_status: null,
    identity_session_id: null,
    ...over,
  });

  const renderVerification = async () => {
    const { VerificationSection } = await import('@/components/dashboard/VerificationSection');
    return render(
      <MemoryRouter>
        <VerificationSection />
      </MemoryRouter>,
    );
  };

  it('loads as the hairline skeleton, not four stat boxes', async () => {
    fleet.current = { customers: [], loading: true, refreshCustomers: async () => undefined };
    await renderVerification();
    expect(screen.getByRole('status', { name: 'Loading customer verification' })).toBeInTheDocument();
    expect(screen.getByTestId('skeleton-module-body')).toBeInTheDocument();
  });

  it('draws ID states as the house badge variants and filters with the shared chips', async () => {
    fleet.current = {
      loading: false,
      refreshCustomers: async () => undefined,
      customers: [
        customer('a', { identity_status: 'created' }),
        customer('b', { identity_status: 'processing' }),
        customer('c', { identity_status: 'verified', id_verified_at: '2026-07-28T10:00:00Z', insurance_verified: true }),
      ],
    };
    await renderVerification();
    for (const label of ['Link sent', 'Processing']) {
      const badge = screen.getByText(label).closest('div');
      // neutral: foreground at 70 % on the muted pill, no outline (the grey-on-grey pill was under 4.5:1).
      expect(badge?.className).toContain('text-foreground/70');
      expect(badge?.className).toContain('border-transparent');
    }
    expect(screen.getByText('Customer a').className).toContain('row-title');
    // Round 7 (opus-B R6-4): the rail's cells are the one filter; the chip row is gone. The list opens on
    // everyone, those who need action first.
    expect(screen.queryByRole('group', { name: 'Which customers to list' })).toBeNull();
    expect(within(screen.getByTestId('kpi-all')).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('ID verified · Jul 28, 2026').closest('div')?.className).toContain('text-success-text');
    expect(screen.getByPlaceholderText('Search customers')).toBeInTheDocument();
  });
});

describe('Vault → Verification: the rail is the filter (round 7, opus-B R6-4)', () => {
  const person = (id: string, over: Record<string, unknown>) => ({
    id, full_name: `Person ${id}`, email: null, phone: null, drivers_license: null, license_expiry: null,
    insurance_provider: null, insurance_policy: null, insurance_expiry: null, id_verified: false, id_document_url: null,
    id_verified_at: null, insurance_verified: false, insurance_document_url: null, insurance_verified_at: null,
    total_bookings: 0, identity_status: null, identity_session_id: null, ...over,
  });

  it('a pressed cell narrows the list; a cell that would list everyone or nobody is not a filter', async () => {
    fleet.current = {
      loading: false,
      refreshCustomers: async () => undefined,
      customers: [
        person('a', {}),
        person('b', {}),
        person('c', { identity_status: 'verified' }),
      ],
    };
    const { VerificationSection } = await import('@/components/dashboard/VerificationSection');
    render(<MemoryRouter><VerificationSection /></MemoryRouter>);
    const unverified = within(screen.getByTestId('kpi-unverified')).getByRole('button');
    fireEvent.click(unverified);
    expect(unverified).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Person c')).toBeNull();
    expect(screen.getByText('Person a')).toBeInTheDocument();
    // No one is fully verified and no date is near: those cells are plain figures, not filters.
    expect(within(screen.getByTestId('kpi-verified')).queryByRole('button')).toBeNull();
    expect(within(screen.getByTestId('kpi-expiring')).queryByRole('button')).toBeNull();
  });
});

describe('Vault → Claims has one filter: its rail (opus-B R5-3, R5-5)', () => {
  it('the rail cells filter the list; there is no second chip row', async () => {
    fleet.current = {
      vehicles: [{ id: 'v1', name: 'Demo GT' }],
      maintenance: [],
      damageClaims: [
        { id: 'c1', vehicle_id: 'v1', claim_status: 'open', severity: 'minor', description: 'Open scratch', estimated_cost: 100, actual_cost: null, reported_date: '2026-11-28', team_id: null },
        { id: 'c2', vehicle_id: 'v1', claim_status: 'resolved', severity: 'major', description: 'Fixed dent', estimated_cost: 200, actual_cost: 250, reported_date: '2026-11-20', team_id: null },
      ],
    };
    const { DamageClaimsSection } = await import('@/components/dashboard/DamageClaimsSection');
    render(<DamageClaimsSection />);
    expect(screen.queryByRole('button', { name: 'All' })).toBeNull();
    const rail = screen.getByLabelText('Claim totals');
    const resolved = within(screen.getByTestId('kpi-resolved')).getByRole('button');
    expect(resolved).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(resolved);
    expect(resolved).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Open scratch')).toBeNull();
    expect(screen.getByText('Fixed dent')).toBeInTheDocument();
    expect(within(rail).getAllByRole('button')).toHaveLength(4);
  });
});

describe('Demand forecast rows: plain figures and a tappable evidence word (opus-B R5-6, R5-11)', () => {
  const days = Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-0${i + 2}`, demand: 50 }));
  const facts = { yoyChange: null, momChange: null, avgBookingDuration: '3 days' };
  const major: ImpactEvent = {
    id: 'e1',
    name: 'Art Week',
    date: '2026-12-02',
    category: 'festival',
    attendance: 76000,
    impactScore: 81,
    tier: 'major',
    evidence: 'curated',
    segmentImpact: { exotic: 1.36, sports: 1.32, luxury: 1.21, suv: 1.0 },
  };
  const notable: ImpactEvent = { ...major, id: 'e2', name: 'Boat Show', tier: 'notable', evidence: 'listed' };

  it('one muted line for the other groups, no pill cloud, and the evidence word on every row', () => {
    const { container } = render(
      <EventImpactOverview events={[major, notable]} segmentMultipliers={null} days={days} loading={false} facts={facts} />,
    );
    expect(screen.getAllByText('Also Sports cars +30–35%').length).toBeGreaterThan(0);
    expect(container.querySelector('.rounded-full.px-2.py-0\\.5.text-xs.font-medium.tabular-nums')).toBeNull();
    // The compact row writes "Listed" out, and it is a button: tap and keyboard open the explanation.
    const listed = screen.getByRole('button', { name: 'Listed: what this means' });
    expect(listed).toHaveTextContent('Listed');
    fireEvent.click(listed);
    expect(screen.getByText(/Counts at half weight/)).toBeInTheDocument();
  });
});

describe('Margin (opus-B empty hero, sonnet-B R5-3, opus-B R5-7)', () => {
  const empty = marginSummary({ bookings: [], payments: [], expenses: [], payouts: [], pendingPayouts: [] });

  it('an empty period is one plain line, not a hero figure with a pill', () => {
    const { container } = render(<MarginOverview loading={false} summary={empty} empty />);
    const line = screen.getByTestId('margin-empty-period');
    expect(line.textContent).toContain('Operator net');
    expect(line.textContent).toContain('No activity');
    expect(container.querySelector('.lg\\:text-\\[2\\.5rem\\]')).toBeNull();
    expect(container.querySelector('.rounded-full')).toBeNull();
  });

  it('the period headline is not drawn over the all-time Partners and Payouts tabs', () => {
    expect(['vehicles', 'expenses', 'review', 'deposits'].every(showsPeriodSummary)).toBe(true);
    expect(showsPeriodSummary('partners')).toBe(false);
    expect(showsPeriodSummary('payouts')).toBe(false);
  });

  it('a flagged payout explains itself in words', () => {
    expect(reconcileNote('  ')).toMatch(/Check the amount before paying it/);
    expect(reconcileNote('Dates moved')).toBe('Dates moved');
  });
});

describe('Pulse → Attention required (sonnet-B R5-4, opus-B R5-9)', () => {
  it('gives every kind of row its own icon', () => {
    const icons = Object.values(ATTENTION_ICONS);
    expect(new Set(icons).size).toBe(icons.length);
  });
});
