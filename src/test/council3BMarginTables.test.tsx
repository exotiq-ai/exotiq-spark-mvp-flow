import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PartnerPayoutsTab } from '@/components/margin/PartnerPayoutsTab';
import { PartnersTab } from '@/components/margin/PartnersTab';
import { DepositLedgerTab } from '@/components/margin/DepositLedgerTab';
import { VehiclePnLTable } from '@/components/margin/VehiclePnLTable';
import { ExpensesTab } from '@/components/margin/ExpensesTab';
import { ReviewTab } from '@/components/margin/ReviewTab';

// Council round 2 (Margin tables): Payouts rendered every payout ever made, in a 10-column table that only
// scrolled sideways on a phone, with raw status keys and "7/23/2026" dates; Partners showed "$0.00" in amber
// and "Ach"; the P&L empty sentence was a table cell that started off-screen.

const screenIs = vi.hoisted(() => ({ desktop: true }));
vi.mock('@/hooks/use-mobile', () => ({
  useIsDesktop: () => screenIs.desktop,
  useIsMobile: () => !screenIs.desktop,
}));

const db = vi.hoisted(() => ({ tables: {} as Record<string, unknown[]> }));
vi.mock('@/integrations/supabase/client', () => {
  // Any chain of filters resolves to the fixture rows of its table.
  const chain = (table: string) => {
    const result = { data: db.tables[table] ?? [], error: null };
    const query: Record<string, unknown> = {};
    for (const step of ['select', 'eq', 'in', 'order', 'lte', 'gte', 'neq', 'is', 'limit']) query[step] = () => query;
    query.then = (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve);
    return query;
  };
  // The review queue listens for changes; the listener is inert here.
  const channel: Record<string, unknown> = {};
  channel.on = () => channel;
  channel.subscribe = () => channel;
  return {
    supabase: {
      from: (table: string) => chain(table),
      rpc: async () => ({ error: null }),
      channel: () => channel,
      removeChannel: () => undefined,
    },
  };
});
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ isOwnerOrAdmin: true, isManagerOrHigher: true, loading: false }) }));
// One period object for every render: the tabs refetch whenever `start` or `end` changes identity.
const period = vi.hoisted(() => ({ start: new Date('2026-12-01T00:00:00Z'), end: new Date('2026-12-31T00:00:00Z') }));
vi.mock('@/components/margin/MarginFiltersContext', () => ({ useMarginFilters: () => period }));

const partners = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock('@/hooks/usePartners', () => ({
  usePartners: () => ({ partners: partners.rows, loading: false, deactivate: async () => undefined }),
}));
vi.mock('@/components/margin/PartnerDialog', () => ({ PartnerDialog: () => null }));
vi.mock('@/components/margin/PartnerStatementDrawer', () => ({ PartnerStatementDrawer: () => null }));
vi.mock('@/components/margin/AddExpenseDialog', () => ({ AddExpenseDialog: () => null }));
vi.mock('@/components/margin/RecurringTemplatesTab', () => ({ RecurringTemplatesTab: () => null }));
vi.mock('@/components/margin/ReceiptUploadDialog', () => ({ ReceiptUploadDialog: () => null }));

const marginData = vi.hoisted(() => ({
  current: { loading: false, bookings: [], expenses: [], payouts: [] } as Record<string, unknown>,
}));
vi.mock('@/components/margin/useMarginData', async () => {
  const rules = await vi.importActual<typeof import('@/lib/marginSummary')>('@/lib/marginSummary');
  return { ...rules, useMarginData: () => marginData.current };
});

const payout = (i: number, status: string) => ({
  id: `p${i}`,
  booking_id: `booking-${i}`,
  partner_id: 'partner-1',
  vehicle_id: 'vehicle-1',
  gross_rental_base: 1000,
  platform_fee_amount: 100,
  net_after_fee: 900,
  net_to_partner: 450.5,
  split_type: 'percentage',
  split_value_snapshot: 50,
  operator_adjustments: 0,
  status,
  paid_at: status === 'paid' ? '2026-11-20T12:00:00Z' : null,
  created_at: '2026-07-23T12:00:00Z',
  payout_reference: null,
  payout_method: status === 'paid' ? 'ach' : null,
  void_reason: null,
  voided_at: null,
});
const payoutFixtures = (pending: number, paid: number) => ({
  partner_payouts: [
    ...Array.from({ length: pending }, (_, i) => payout(i, 'pending')),
    ...Array.from({ length: paid }, (_, i) => payout(1000 + i, 'paid')),
  ],
  vehicle_partners: [{ id: 'partner-1', name: 'Northside Motor Partners' }],
  vehicles: [{ id: 'vehicle-1', make: 'Audi', model: 'S8', name: null }],
  bookings: [],
});
const selectBoxes = () => screen.queryAllByRole('checkbox', { name: /^Select payout for/ });

beforeEach(() => {
  screenIs.desktop = true;
  db.tables = {};
  partners.rows = [];
});

describe('Margin → Payouts', () => {
  it('opens on Pending when any payout is pending, 25 at a time', async () => {
    db.tables = payoutFixtures(30, 5);
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(selectBoxes()).toHaveLength(25));

    expect(screen.getByRole('combobox', { name: 'Filter by payout status' })).toHaveTextContent('Pending');
    // Round 5: the count sits beside the heading, not inside it.
    expect(screen.getByText('25 of 30')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Partner payouts' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Show 5 more/ }));
    expect(selectBoxes()).toHaveLength(30);
    expect(screen.queryByRole('button', { name: /Show \d+ more/ })).not.toBeInTheDocument();
  });

  it('opens on all statuses when nothing is pending', async () => {
    db.tables = payoutFixtures(0, 3);
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(screen.getAllByText('Paid')).toHaveLength(3));
    expect(screen.getByRole('combobox', { name: 'Filter by payout status' })).toHaveTextContent('All statuses');
  });

  it('writes sentence-case headings and statuses, house dates and tabular money', async () => {
    db.tables = payoutFixtures(2, 0);
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(selectBoxes()).toHaveLength(2));

    expect(screen.getByText('Partner payouts')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'To partner' })).toBeInTheDocument();
    expect(screen.getAllByText('Pending').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText('pending')).not.toBeInTheDocument();
    expect(screen.getAllByText(/^Jul 2[23], 2026$/)).toHaveLength(2);
    expect(screen.queryByText(/\d+\/\d+\/\d{4}/)).not.toBeInTheDocument();

    const amount = screen.getAllByText('$450.50')[0];
    expect(amount.className).toContain('tabular-nums');
    const reference = screen.getAllByText('booking-')[0];
    expect(reference.className).toContain('whitespace-nowrap');
    // The 16 px box sits in a 40 px label.
    expect(selectBoxes()[0].closest('label')?.className).toMatch(/\bh-10\b.*\bw-10\b/);
  });

  it('below lg is one stacked row per payout, with the amount, status and action in view', async () => {
    screenIs.desktop = false;
    db.tables = payoutFixtures(2, 0);
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(selectBoxes()).toHaveLength(2));

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    const row = within(rows[0]);
    expect(row.getByText('Northside Motor Partners')).toBeInTheDocument();
    expect(row.getByText('$450.50')).toBeInTheDocument();
    expect(row.getByText('Pending')).toBeInTheDocument();
    expect(row.getByRole('button', { name: /^Actions for payout to Northside Motor Partners/ })).toBeInTheDocument();
    expect(row.getByRole('button', { name: /^Show payout details/ })).toBeInTheDocument();
  });

  it('says there are no payouts outside the table', async () => {
    db.tables = payoutFixtures(0, 0);
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(screen.getByText('No partner payouts yet.')).toBeInTheDocument());
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});

describe('Margin → Partners', () => {
  const setUp = () => {
    partners.rows = [
      { id: 'partner-1', name: 'Northside Motor Partners', email: 'pay@northside.example', phone: null, payout_method: 'ach', is_active: true },
      { id: 'partner-2', name: 'Harbor Fleet Co', email: null, phone: null, payout_method: 'wire', is_active: true },
    ];
    db.tables = {
      vehicles: [{ id: 'vehicle-1', partner_id: 'partner-1' }],
      partner_payouts: [
        { partner_id: 'partner-1', net_to_partner: 300, status: 'pending' },
        { partner_id: 'partner-2', net_to_partner: 900, status: 'paid' },
      ],
    };
  };

  it('writes ACH as an initialism and colours Outstanding only when something is owed', async () => {
    setUp();
    render(<PartnersTab />);
    await waitFor(() => expect(screen.getByText('$300.00')).toBeInTheDocument());

    // Round 10: the method is in the line under the name below 2xl and in its column from 2xl.
    expect(screen.getAllByText('ACH').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Wire').length).toBeGreaterThan(0);
    expect(screen.getByRole('columnheader', { name: 'Lifetime paid' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New partner/ })).toBeInTheDocument();

    expect(screen.getByText('$300.00').className).toContain('text-warning-text');
    const harbor = screen.getByRole('button', { name: 'Open statement for Harbor Fleet Co' }).closest('tr') as HTMLElement;
    expect(within(harbor).getByText('$0.00').className).not.toContain('text-warning-text');
  });

  it('below lg is one stacked row per partner with its actions', async () => {
    screenIs.desktop = false;
    setUp();
    render(<PartnersTab />);
    await waitFor(() => expect(screen.getByText(/\$300\.00 outstanding/)).toBeInTheDocument());
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Edit partner Harbor Fleet Co' })).toBeInTheDocument();
    expect(screen.getByText(/\$0\.00 outstanding/).className).not.toContain('text-warning-text');
  });
});

describe('Margin → Deposits, P&L, Expenses, Review', () => {
  it('Deposits: sentence-case statuses and house dates, stacked below lg', async () => {
    db.tables = {
      deposit_ledger: [
        {
          booking_id: 'b1',
          customer_name: 'Renter One',
          deposit_held: 1500,
          security_deposit_status: 'held',
          start_date: '2026-12-02T10:00:00Z',
          end_date: '2026-12-05T10:00:00Z',
          booking_status: 'confirmed',
        },
      ],
    };
    const desktop = render(<DepositLedgerTab />);
    await waitFor(() => expect(screen.getByText('Renter One')).toBeInTheDocument());
    expect(screen.getByText('Deposit ledger')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Held amount' })).toBeInTheDocument();
    expect(screen.getByText('Held')).toBeInTheDocument();
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByText(/^Dec \d, 2026 – Dec \d, 2026$/)).toBeInTheDocument();
    desktop.unmount();

    screenIs.desktop = false;
    render(<DepositLedgerTab />);
    await waitFor(() => expect(screen.getByText('Renter One')).toBeInTheDocument());
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(screen.getByRole('listitem')).getByText('$1,500.00')).toBeInTheDocument();
  });

  it('P&L: the empty sentence is not a table cell', () => {
    marginData.current = { loading: false, bookings: [], expenses: [], payouts: [] };
    render(<VehiclePnLTable />);
    expect(screen.getByText(/^No vehicle activity in this period\./)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('Per-vehicle P&L')).toBeInTheDocument();
  });

  it('P&L: below lg is one stacked row per vehicle that opens its detail', async () => {
    screenIs.desktop = false;
    db.tables = { vehicles: [{ id: 'vehicle-1', make: 'Audi', model: 'S8' }] };
    marginData.current = {
      loading: false,
      bookings: [{ id: 'b1', vehicle_id: 'vehicle-1', total_value: 2000, platform_fee_amount: 200, status: 'completed', start_date: '2026-12-02', end_date: '2026-12-05', customer_name: 'Renter One', booking_ref: 'BK-00001', booking_source: 'direct' }],
      expenses: [],
      payouts: [],
    };
    render(
      <MemoryRouter>
        <VehiclePnLTable />
      </MemoryRouter>,
    );
    const row = await screen.findByRole('button', { name: /Audi S8/ });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(row).toHaveTextContent('1 booking');
    expect(screen.getByText('Sort by')).toBeInTheDocument();
    fireEvent.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('BK-00001')).toBeInTheDocument();
  });

  it('Expenses: the inner switch says Logged and Recurring, and the button is sentence case', async () => {
    db.tables = {
      vehicle_expenses: [
        { id: 'e1', expense_type: 'oil_change', amount: 120, expense_date: '2026-12-03', vendor: 'Garage One', notes: null, vehicle_id: null, source_module: 'margin_manual' },
      ],
      vehicles: [],
    };
    render(
      <MemoryRouter>
        <ExpensesTab />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('Dec 3, 2026')).toBeInTheDocument());
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Logged', 'Recurring']);
    expect(screen.getByRole('button', { name: /Add expense/ })).toBeInTheDocument();
    expect(screen.getByText('Oil change')).toBeInTheDocument();
    expect(screen.getByText('Manual')).toBeInTheDocument();
  });

  it('Review: the header does not advertise receipt scanning while it is off', async () => {
    db.tables = { vehicle_expenses: [], vehicles: [] };
    render(<ReviewTab />);
    await waitFor(() => expect(screen.getByText(/Nothing to review/)).toBeInTheDocument());
    expect(screen.getByText('Review queue')).toBeInTheDocument();
    expect(screen.queryByText(/Receipt scanning is not available/)).not.toBeInTheDocument();
  });
});
