import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { marginSummary, sumOverhead, uncountedExpenseNote, staleDepositBookingIds } from '@/lib/marginSummary';
import { MarginDataProvider, useMarginData } from '@/components/margin/useMarginData';
import { ExpensesTab } from '@/components/margin/ExpensesTab';
import { DepositLedgerTab } from '@/components/margin/DepositLedgerTab';
import { MarginActionStrip } from '@/components/margin/MarginActionStrip';
import { ReviewTab } from '@/components/margin/ReviewTab';
import { PartnerPayoutsTab } from '@/components/margin/PartnerPayoutsTab';
import { MarginFilterBar } from '@/components/margin/MarginFilterBar';
import { VehiclePnLTable } from '@/components/margin/VehiclePnLTable';

// Council round 10 → 11, area B (Margin). fable-B R10-1 … R10-4, opus-B R10-1, R10-2, sonnet-B R10-1, R10-2.

vi.mock('@/hooks/use-mobile', () => ({ useIsDesktop: () => true, useIsMobile: () => false }));

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  rpc: [] as { fn: string; args: Record<string, unknown> }[],
}));
vi.mock('@/integrations/supabase/client', () => {
  // A small query engine: eq / in / lte / gte apply to a fixture column when the row has it; the rest pass through.
  const chain = (table: string) => {
    let rows = [...(db.tables[table] ?? [])];
    const keep = (col: string, test: (v: unknown) => boolean) => {
      rows = rows.filter((r) => !(col in r) || test(r[col]));
    };
    const query: Record<string, unknown> = {};
    for (const step of ['select', 'order', 'neq', 'is', 'limit', 'or']) query[step] = () => query;
    query.eq = (col: string, v: unknown) => { keep(col, (x) => x === v); return query; };
    query.in = (col: string, vs: unknown[]) => { keep(col, (x) => vs.includes(x)); return query; };
    query.lte = (col: string, v: string) => { keep(col, (x) => String(x) <= v); return query; };
    query.gte = (col: string, v: string) => { keep(col, (x) => String(x) >= v); return query; };
    query.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: rows, count: rows.length, error: null }).then(resolve);
    return query;
  };
  const channel: Record<string, unknown> = {};
  channel.on = () => channel;
  channel.subscribe = () => channel;
  return {
    supabase: {
      from: (table: string) => chain(table),
      rpc: async (fn: string, args: Record<string, unknown>) => { db.rpc.push({ fn, args }); return { error: null }; },
      channel: () => channel,
      removeChannel: () => undefined,
    },
  };
});
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ isOwnerOrAdmin: true, isManagerOrHigher: true, loading: false }) }));
const filters = vi.hoisted(() => ({
  start: new Date('2026-12-01T00:00:00Z'),
  end: new Date('2026-12-31T00:00:00Z'),
  preset: 'this_month',
  locationIds: [] as string[],
  vehicleIds: [] as string[],
  sources: [] as string[],
  setPreset: () => undefined,
  setRange: () => undefined,
  setLocationIds: () => undefined,
  setVehicleIds: () => undefined,
  setSources: () => undefined,
  reset: () => undefined,
}));
vi.mock('@/components/margin/MarginFiltersContext', () => ({ useMarginFilters: () => filters, SOURCE_OPTIONS: [] }));
vi.mock('@/components/margin/AddExpenseDialog', () => ({ AddExpenseDialog: () => null }));
vi.mock('@/components/margin/RecurringTemplatesTab', () => ({ RecurringTemplatesTab: () => null }));
vi.mock('@/components/margin/ReceiptUploadDialog', () => ({ ReceiptUploadDialog: () => null }));

const VEHICLES = [{ id: 'car-1', make: 'Example', model: 'One', name: null, location_id: 'loc-a', partner_id: null }];

beforeEach(() => {
  filters.locationIds = [];
  filters.vehicleIds = [];
  filters.sources = [];
  filters.preset = 'this_month';
  db.tables = {};
  db.rpc = [];
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => {};
});

describe('Review → Reject asks in the app, and Cancel rejects nothing (fable-B R10-1)', () => {
  const setUp = () => {
    db.tables = {
      vehicle_expenses: [
        { id: 'exp-9', vehicle_id: null, booking_id: null, expense_type: 'damage', amount: 4000, expense_date: '2026-12-03', vendor: 'Body Shop E', notes: null, source_module: 'damage', review_reason: null, auto_routed_reason: null, requires_admin_approval: false, ai_confidence: null, ai_parsed_fields: null, receipt_url: null, linked_damage_claim_id: null, status: 'pending_review' },
      ],
      vehicles: VEHICLES,
      bookings: [],
    };
    render(<ReviewTab />);
  };
  const openReject = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /Reject/ }));
    return screen.findByRole('dialog', { name: 'Reject this expense?' });
  };

  it('never uses the browser prompt', async () => {
    const prompt = vi.spyOn(window, 'prompt');
    setUp();
    await openReject();
    expect(prompt).not.toHaveBeenCalled();
    prompt.mockRestore();
  });

  it('Cancel and Escape close the dialog and call nothing', async () => {
    setUp();
    let dialog = await openReject();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    dialog = await openReject();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(db.rpc).toHaveLength(0);
  });

  it('"Reject expense" rejects, with the reason typed', async () => {
    setUp();
    const dialog = await openReject();
    fireEvent.change(within(dialog).getByLabelText('Reason (optional)'), { target: { value: 'Duplicate receipt' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject expense' }));
    await waitFor(() => expect(db.rpc).toHaveLength(1));
    expect(db.rpc[0]).toEqual({ fn: 'review_expense', args: { p_expense_id: 'exp-9', p_action: 'reject', p_notes: 'Duplicate receipt' } });
  });
});

/** The summary's expense total for the current filters, printed beside the list under test. */
function SummaryProbe() {
  const { loading, expenses, bookings, payments, payouts, pendingPayouts } = useMarginData();
  if (loading) return null;
  const s = marginSummary({ bookings, payments, expenses, payouts, pendingPayouts });
  return (
    <output data-testid="summary-expenses" data-count={expenses.length}>
      {(s.vehicleExpenses + sumOverhead(expenses)).toFixed(2)}
    </output>
  );
}

const expense = (id: string, vendor: string, amount: number, status: string, vehicle_id: string | null = 'car-1') => ({
  id, vehicle_id, location_id: null, expense_type: 'fuel', amount, expense_date: '2026-12-03', source_module: 'manual', vendor, notes: null, status,
});

describe('Expenses: the list counts what the summary counts (fable-B R10-2, sonnet-B R10-1)', () => {
  it('with one confirmed, one pending and one rejected expense, the count and total equal the summary', async () => {
    db.tables = {
      vehicles: VEHICLES,
      vehicle_expenses: [
        expense('e-1', 'Pump A', 100, 'confirmed'),
        expense('e-2', 'Shop B', 4000, 'pending_review'),
        expense('e-3', 'Shop C', 900, 'rejected'),
      ],
      bookings: [],
      partner_payouts: [],
    };
    render(
      <MemoryRouter>
        <MarginDataProvider>
          <SummaryProbe />
          <ExpensesTab />
        </MarginDataProvider>
      </MemoryRouter>,
    );
    const summary = await screen.findByTestId('summary-expenses');
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(4));
    // Every expense stays listed …
    for (const v of ['Pump A', 'Shop B', 'Shop C']) expect(screen.getByText(v)).toBeInTheDocument();
    // … the count beside the title and the counted total are the summary's.
    expect(screen.getByTestId('expenses-count')).toHaveTextContent(/^1$/);
    expect(Number(summary.textContent)).toBe(100);
    expect(summary.getAttribute('data-count')).toBe('1');
    // The other two say what they are, in words, with house badges.
    const pending = screen.getByText('Shop B').closest('tr') as HTMLElement;
    const rejected = screen.getByText('Shop C').closest('tr') as HTMLElement;
    expect(within(pending).getByText('Pending review')).toBeInTheDocument();
    expect(within(rejected).getByText('Rejected')).toBeInTheDocument();
    expect(within(screen.getByText('Pump A').closest('tr') as HTMLElement).queryByText(/Pending review|Rejected/)).toBeNull();
    expect(screen.queryByText('pending_review')).toBeNull();
    expect(screen.getByText('1 pending review and 1 rejected are listed but not counted.')).toBeInTheDocument();
  });

  it('the note says exactly what is there', () => {
    expect(uncountedExpenseNote([{ status: 'confirmed' }])).toBeNull();
    expect(uncountedExpenseNote([{ status: 'pending_review' }])).toBe('1 pending review is listed but not counted.');
    expect(uncountedExpenseNote([{ status: 'rejected' }, { status: 'rejected' }])).toBe('2 rejected are listed but not counted.');
  });
});

describe('Expenses and Deposits: a filter that hides every row says so (opus-B R10-2)', () => {
  it('Expenses: "No expenses match these filters." when the period has rows; the period line when it has none', async () => {
    filters.vehicleIds = ['car-9'];
    db.tables = { vehicles: VEHICLES, vehicle_expenses: [expense('e-1', 'Pump A', 100, 'confirmed')] };
    const { unmount } = render(<MemoryRouter><ExpensesTab /></MemoryRouter>);
    expect(await screen.findByText('No expenses match these filters.')).toBeInTheDocument();
    unmount();
    db.tables = { vehicles: VEHICLES, vehicle_expenses: [] };
    render(<MemoryRouter><ExpensesTab /></MemoryRouter>);
    expect(await screen.findByText('No expenses in this period.')).toBeInTheDocument();
  });

  it('Deposits: "No deposits match these filters." when the period has rows; the period line when it has none', async () => {
    filters.vehicleIds = ['car-9'];
    db.tables = {
      deposit_ledger: [{ booking_id: 'bk-1', customer_name: 'Customer One', deposit_held: 500, security_deposit_status: 'held', start_date: '2026-12-02', end_date: '2026-12-04', booking_status: 'confirmed' }],
      bookings: [{ id: 'bk-1', vehicle_id: 'car-1', booking_source: 'direct' }],
      vehicles: VEHICLES,
    };
    const { unmount } = render(<DepositLedgerTab />);
    expect(await screen.findByText('No deposits match these filters.')).toBeInTheDocument();
    unmount();
    db.tables = { deposit_ledger: [], vehicles: VEHICLES };
    render(<DepositLedgerTab />);
    expect(await screen.findByText('No deposits tracked in this period.')).toBeInTheDocument();
  });
});

describe('Held deposits: the strip and the tab it opens show the same ones (sonnet-B R10-2)', () => {
  const setUp = () => {
    db.tables = {
      // One booking in the open period, one from the summer whose deposit is still held.
      deposit_ledger: [
        { booking_id: 'bk-1', customer_name: 'Customer One', deposit_held: 500, security_deposit_status: 'released', start_date: '2026-12-02', end_date: '2026-12-04', booking_status: 'completed' },
        { booking_id: 'bk-7', customer_name: 'Customer Seven', deposit_held: 1500, security_deposit_status: 'held', start_date: '2026-07-02', end_date: '2026-07-05', booking_status: 'completed' },
      ],
      // Two held deposit payments on the summer booking: one deposit.
      payments: [
        { id: 'pay-1', booking_id: 'bk-7', payment_type: 'deposit', payment_status: 'held', transaction_date: '2026-07-01T10:00:00Z' },
        { id: 'pay-2', booking_id: 'bk-7', payment_type: 'deposit', payment_status: 'held', transaction_date: '2026-07-01T11:00:00Z' },
      ],
      bookings: [{ id: 'bk-1', vehicle_id: 'car-1', booking_source: 'direct' }, { id: 'bk-7', vehicle_id: 'car-1', booking_source: 'direct' }],
      vehicles: VEHICLES,
      vehicle_expenses: [],
      partner_payouts: [],
    };
  };

  it('the strip counts deposits (one per booking) and says "all periods"', async () => {
    setUp();
    render(
      <MarginDataProvider>
        <MarginActionStrip onNavigate={() => undefined} activeTab="expenses" />
      </MarginDataProvider>,
    );
    expect(await screen.findByText('1 deposit held over 7 days')).toBeInTheDocument();
    expect(screen.getByText('Release or apply, all periods')).toBeInTheDocument();
    expect(staleDepositBookingIds([{ booking_id: 'bk-7' }, { booking_id: 'bk-7' }, { booking_id: null }])).toEqual(['bk-7']);
  });

  it('the Deposits tab lists them above the period ledger, in their own titled group', async () => {
    setUp();
    render(<DepositLedgerTab />);
    const group = await screen.findByRole('region', { name: /Held over 7 days/ });
    expect(within(group).getByText('all periods')).toBeInTheDocument();
    expect(within(group).getByText('Customer Seven')).toBeInTheDocument();
    expect(within(group).queryByText('Customer One')).toBeNull();
    expect(screen.getByRole('heading', { name: 'In this period' })).toBeInTheDocument();
    expect(screen.getByText('Customer One')).toBeInTheDocument();
  });

  it('no group and no extra heading when nothing is held over 7 days', async () => {
    setUp();
    db.tables.payments = [];
    render(<DepositLedgerTab />);
    expect(await screen.findByText('Customer One')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Held over/ })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'In this period' })).toBeNull();
  });
});

const payout = (id: string, partner: string, booking: string) => ({
  id, booking_id: booking, partner_id: partner, vehicle_id: 'car-1', gross_rental_base: 1000, platform_fee_amount: 100,
  net_after_fee: 900, net_to_partner: 450, split_type: 'percentage', split_value_snapshot: 50, operator_adjustments: 0,
  status: 'pending', paid_at: null, created_at: '2026-11-23T12:00:00Z', payout_reference: null, payout_method: null,
  void_reason: null, voided_at: null,
});
const payoutTables = () => ({
  partner_payouts: [payout('po-1', 'p-a', 'bk-a1'), payout('po-2', 'p-a', 'bk-a2'), payout('po-3', 'p-b', 'bk-b1')],
  vehicle_partners: [{ id: 'p-a', name: 'Alpha Example Partners' }, { id: 'p-b', name: 'Bravo Example Partners' }],
  vehicles: VEHICLES,
  bookings: [
    { id: 'bk-a1', booking_ref: 'BK-00101', start_date: '2026-11-01', end_date: '2026-11-03' },
    { id: 'bk-a2', booking_ref: 'BK-00102', start_date: '2026-11-04', end_date: '2026-11-06' },
    { id: 'bk-b1', booking_ref: 'BK-00201', start_date: '2026-11-07', end_date: '2026-11-09' },
  ],
});
const pickPartner = async (name: string) => {
  fireEvent.keyDown(screen.getByRole('combobox', { name: 'Filter by partner' }), { key: 'ArrowDown' });
  fireEvent.keyDown(await screen.findByRole('option', { name }), { key: 'Enter' });
};

describe('Payouts: "Mark N paid" acts only on ticked rows in view (fable-B R10-4)', () => {
  it('a partner filter that hides ticked rows drops them, so N is the ticked rows in view and Confirm pays only those', async () => {
    db.tables = payoutTables();
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(screen.getAllByRole('checkbox', { name: /^Select payout for/ })).toHaveLength(3));
    fireEvent.click(screen.getByRole('checkbox', { name: /Alpha.*BK-00101/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Alpha.*BK-00102/ }));
    expect(screen.getByRole('button', { name: /Mark 2 paid/ })).toBeInTheDocument();

    await pickPartner('Bravo Example Partners');
    await waitFor(() => expect(screen.getAllByRole('checkbox', { name: /^Select payout for/ })).toHaveLength(1));
    expect(screen.queryByRole('button', { name: /Mark \d+ paid/ })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: /Bravo.*BK-00201/ }));
    fireEvent.click(screen.getByRole('button', { name: /Mark 1 paid/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Mark 1 payout as paid' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(db.rpc).toHaveLength(1));
    expect(db.rpc[0].args).toMatchObject({ p_payout_id: 'po-3', p_action: 'mark_paid' });
  });

  it('"Select all pending" ticks the rows in view only', async () => {
    db.tables = payoutTables();
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(screen.getAllByRole('checkbox', { name: /^Select payout for/ })).toHaveLength(3));
    await pickPartner('Alpha Example Partners');
    await waitFor(() => expect(screen.getAllByRole('checkbox', { name: /^Select payout for/ })).toHaveLength(2));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all pending payouts' }));
    expect(screen.getByRole('button', { name: /Mark 2 paid/ })).toBeInTheDocument();
  });
});

describe('Payouts table fits its card beside the sidebar (fable-B R10-3)', () => {
  it('Vehicle and Booking are columns from 2xl only, with a muted line under the partner below it', async () => {
    db.tables = payoutTables();
    render(<PartnerPayoutsTab />);
    const table = await screen.findByTestId('payouts-table');
    const head = (name: string) => within(table).getByRole('columnheader', { name });
    for (const name of ['Vehicle', 'Booking']) expect(head(name).className).toMatch(/\bhidden\b.*\b2xl:table-cell\b/);
    for (const name of ['Created', 'Net']) expect(head(name).className).toMatch(/\bhidden\b.*\bxl:table-cell\b/);
    for (const name of ['Partner', 'To partner', 'Status']) expect(head(name).className).not.toContain('hidden');

    const row = screen.getByText('Bravo Example Partners').closest('tr') as HTMLElement;
    const partnerCell = screen.getByText('Bravo Example Partners').closest('td') as HTMLElement;
    // The partner takes what is left and wraps; it never widens the table.
    expect(partnerCell.className).toMatch(/\bw-full\b/);
    expect(partnerCell.className).toMatch(/\bmax-w-0\b/);
    expect(partnerCell.className).not.toContain('whitespace-nowrap');
    const second = partnerCell.querySelector('[data-inline-list]') as HTMLElement;
    expect(second.className).toContain('2xl:hidden');
    expect(second).toHaveTextContent('Example One');
    expect(second).toHaveTextContent('BK-00201');
    expect(within(partnerCell).getByText(/^Created Nov 23, 2026$/).className).toContain('xl:hidden');

    // The row menu is pinned to the right edge.
    const menuCell = within(row).getByRole('button', { name: /^Actions for payout/ }).closest('td') as HTMLElement;
    expect(menuCell.className).toMatch(/\bsticky\b/);
    expect(menuCell.className).toMatch(/\bright-0\b/);
    expect(menuCell.className).toMatch(/\bbg-card\b/);
  });
});

describe('Filters sheet: buttons lay out by what they hold (opus-B R10-1)', () => {
  it('Reset is centred, From / To read from the left, the menus keep label left and chevron right', () => {
    filters.preset = 'custom';
    filters.locationIds = ['loc-1'];
    const { container } = render(<MarginFilterBar vertical />);
    expect((container.firstElementChild as HTMLElement).className).not.toContain('justify-between');
    const reset = screen.getByRole('button', { name: /Reset/ });
    expect(reset.className).not.toMatch(/justify-(between|start)/);
    for (const name of [/^From:/, /^To:/]) expect(screen.getByRole('button', { name }).className).toContain('justify-start');
    for (const name of [/^Locations/, /^Vehicles/, /^Sources/]) {
      expect(screen.getByRole('button', { name }).className).toContain('justify-between');
    }
  });

  it('the inline bar is unchanged', () => {
    filters.preset = 'custom';
    render(<MarginFilterBar />);
    for (const name of [/^From:/, /^Locations/]) {
      expect(screen.getByRole('button', { name }).className).not.toMatch(/justify-(between|start)/);
    }
  });
});

describe('Sweep: Per-vehicle P&L', () => {
  const setUp = () => {
    db.tables = {
      vehicles: [...VEHICLES, { id: 'car-2', make: 'Example', model: 'Two', name: null, location_id: 'loc-a', partner_id: null }],
      bookings: [{ id: 'bk-1', vehicle_id: 'car-1', total_value: 1000, platform_fee_amount: 100, booking_source: 'direct', status: 'completed', start_date: '2026-12-02', end_date: '2026-12-04' }],
      // car-2 has a cost and no booking this period.
      vehicle_expenses: [expense('e-1', 'Pump A', 50, 'confirmed', 'car-1'), expense('e-2', 'Shop B', 300, 'confirmed', 'car-2')],
      partner_payouts: [],
      payments: [],
    };
    render(
      <MarginDataProvider>
        <SummaryProbe />
        <VehiclePnLTable />
      </MarginDataProvider>,
    );
  };

  it('(d) a car with costs and no booking is a row, so the Total counts every cost the summary counts', async () => {
    setUp();
    const summary = await screen.findByTestId('summary-expenses');
    expect(Number(summary.textContent)).toBe(350);
    await waitFor(() => expect(screen.getByText('Total (2)')).toBeInTheDocument());
    const row = screen.getByRole('button', { name: /detail for Example Two/ }).closest('tr') as HTMLElement;
    // Nothing booked: no margin to show.
    expect(within(row).getAllByRole('cell').at(-1)).toHaveTextContent('—');
  });

  it('(b) Fees and Net are columns from xl only, so the table fits beside the sidebar at 1024', async () => {
    setUp();
    await waitFor(() => expect(screen.getByText('Total (2)')).toBeInTheDocument());
    for (const name of [/^Fees/, /^Net/]) {
      expect(screen.getByRole('columnheader', { name }).className).toMatch(/\bhidden\b.*\bxl:table-cell\b/);
    }
    for (const name of [/^Gross/, /^Expenses/, /^Payouts/, /^Operator net/, /^Margin/]) {
      expect(screen.getByRole('columnheader', { name }).className).not.toMatch(/\bhidden\b/);
    }
  });
});
