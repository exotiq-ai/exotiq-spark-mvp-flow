import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ReactNode } from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { PartnerPayoutsTab } from '@/components/margin/PartnerPayoutsTab';
import { AddExpenseDialog } from '@/components/margin/AddExpenseDialog';
import { RecurringTemplateDialog } from '@/components/margin/RecurringTemplateDialog';
import { PartnerDialog } from '@/components/margin/PartnerDialog';
import { DepositLedgerTab } from '@/components/margin/DepositLedgerTab';
import { localDay } from '@/lib/marginDates';

// Council round 11 → 12, area B (Margin): opus-B R11-1, R11-2, R11-3; sonnet-B R11-1, R11-3, R11-4;
// fable-B R11-1, R11-3. Fixture names are invented.

vi.mock('@/hooks/use-mobile', () => ({ useIsDesktop: () => true, useIsMobile: () => false }));

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  rpc: [] as { fn: string; args: Record<string, unknown> }[],
  /** Payout ids whose mark_paid call fails. */
  failIds: new Set<string>(),
}));
vi.mock('@/integrations/supabase/client', () => {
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
      Promise.resolve({ data: rows.map((r) => ({ ...r })), count: rows.length, error: null }).then(resolve);
    return query;
  };
  return {
    supabase: {
      from: (table: string) => chain(table),
      rpc: async (fn: string, args: Record<string, unknown>) => {
        db.rpc.push({ fn, args });
        const id = args.p_payout_id as string;
        if (db.failIds.has(id)) return { error: { message: 'The payout service did not answer.' } };
        const row = (db.tables.partner_payouts ?? []).find((r) => r.id === id);
        if (row && args.p_action === 'mark_paid') {
          if (row.status !== 'pending') return { error: { message: 'Only pending payouts can be marked paid' } };
          row.status = 'paid';
          row.paid_at = args.p_paid_at;
        }
        return { error: null };
      },
      storage: { from: () => ({ upload: async () => ({ error: null }) }) },
    },
  };
});
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1', currency: 'USD' } }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ isOwnerOrAdmin: true, isManagerOrHigher: true, loading: false }) }));
vi.mock('@/hooks/usePartners', () => ({ usePartners: () => ({ create: async () => null, update: async () => null }) }));
const filters = vi.hoisted(() => ({
  start: new Date('2026-12-01T00:00:00Z'),
  end: new Date('2026-12-31T23:59:59Z'),
  preset: 'this_month',
  locationIds: [] as string[],
  vehicleIds: [] as string[],
  sources: [] as string[],
}));
vi.mock('@/components/margin/MarginFiltersContext', async (importActual) => ({
  ...(await importActual<typeof import('@/components/margin/MarginFiltersContext')>()),
  useMarginFilters: () => filters,
}));

beforeEach(() => {
  db.tables = {};
  db.rpc = [];
  db.failIds = new Set();
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => {};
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
  vehicles: [{ id: 'car-1', make: 'Example', model: 'One', name: null }],
  bookings: [
    { id: 'bk-a1', booking_ref: 'BK-00101', start_date: '2026-11-01', end_date: '2026-11-03' },
    { id: 'bk-a2', booking_ref: 'BK-00102', start_date: '2026-11-04', end_date: '2026-11-06' },
    { id: 'bk-b1', booking_ref: 'BK-00201', start_date: '2026-11-07', end_date: '2026-11-09' },
  ],
});
const rowBoxes = () => screen.getAllByRole('checkbox', { name: /^Select payout for/ });
// While a modal dialog is open the page behind it is aria-hidden, so its rows are read with `hidden: true`.
const rowBoxesBehindDialog = () => screen.getAllByRole('checkbox', { name: /^Select payout for/, hidden: true });

describe('Payouts: "Mark N paid" that fails part-way (opus-B R11-1)', () => {
  it('reloads the list, keeps only the rows that failed ticked, says what happened, and Confirm retries the rest', async () => {
    db.tables = payoutTables();
    db.failIds = new Set(['po-2']);
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(rowBoxes()).toHaveLength(3));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all pending payouts' }));
    fireEvent.click(screen.getByRole('button', { name: /Mark 3 paid/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Mark 3 payouts as paid' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    // Every ticked payout is tried once; only its own success counts as paid.
    await waitFor(() => expect(db.rpc).toHaveLength(3));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      '2 of 3 marked paid. 1 failed: The payout service did not answer.',
    );
    // The list is read again: the two paid rows leave the Pending view, the failed one stays ticked.
    await waitFor(() => expect(rowBoxesBehindDialog()).toHaveLength(1));
    expect(screen.getByRole('checkbox', { name: /Alpha.*BK-00102/, hidden: true })).toBeChecked();
    expect(screen.getByRole('dialog', { name: 'Mark 1 payout as paid' })).toBeInTheDocument();

    db.failIds = new Set();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(db.rpc).toHaveLength(4));
    expect(db.rpc[3].args).toMatchObject({ p_payout_id: 'po-2', p_action: 'mark_paid' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('a single payout that fails keeps the dialog open with the reason', async () => {
    db.tables = payoutTables();
    db.failIds = new Set(['po-3']);
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(rowBoxes()).toHaveLength(3));
    fireEvent.click(screen.getByRole('checkbox', { name: /Bravo.*BK-00201/ }));
    fireEvent.click(screen.getByRole('button', { name: /Mark 1 paid/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Mark 1 payout as paid' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('The payout service did not answer.');
    await waitFor(() => expect(rowBoxesBehindDialog()).toHaveLength(3));
    expect(screen.getByRole('checkbox', { name: /Bravo.*BK-00201/, hidden: true })).toBeChecked();
  });
});

describe('Payouts: a row\'s "Mark paid" leaves the ticked rows alone (opus-B R11-3)', () => {
  const openRowMarkPaid = async (name: RegExp) => {
    fireEvent.keyDown(screen.getByRole('button', { name }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: /Mark paid/ }));
  };

  it('acts on that row only; after Cancel the earlier ticks are still there', async () => {
    db.tables = payoutTables();
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(rowBoxes()).toHaveLength(3));
    fireEvent.click(screen.getByRole('checkbox', { name: /Alpha.*BK-00101/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Alpha.*BK-00102/ }));

    await openRowMarkPaid(/Actions for payout to Bravo.*BK-00201/);
    const dialog = await screen.findByRole('dialog', { name: 'Mark 1 payout as paid' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: /Mark 2 paid/ })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Bravo.*BK-00201/ })).not.toBeChecked();
  });

  it('Confirm from the row pays that row only and keeps the ticks', async () => {
    db.tables = payoutTables();
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(rowBoxes()).toHaveLength(3));
    fireEvent.click(screen.getByRole('checkbox', { name: /Alpha.*BK-00101/ }));
    await openRowMarkPaid(/Actions for payout to Bravo.*BK-00201/);
    const dialog = await screen.findByRole('dialog', { name: 'Mark 1 payout as paid' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(db.rpc).toHaveLength(1));
    expect(db.rpc[0].args).toMatchObject({ p_payout_id: 'po-3' });
    await waitFor(() => expect(rowBoxes()).toHaveLength(2));
    expect(screen.getByRole('checkbox', { name: /Alpha.*BK-00101/ })).toBeChecked();
  });
});

describe('Margin dialogs: every field is named by its visible label (fable-B R11-1, opus-B R11-2, sonnet-B R11-4)', () => {
  it('Mark paid: date (today\'s local day, set when the dialog opens), method and reference', async () => {
    db.tables = payoutTables();
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(rowBoxes()).toHaveLength(3));
    fireEvent.click(screen.getByRole('checkbox', { name: /Bravo.*BK-00201/ }));
    fireEvent.click(screen.getByRole('button', { name: /Mark 1 paid/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Payout date')).toHaveValue(localDay(new Date()));
    expect(within(dialog).getByLabelText('Method')).toHaveTextContent('ACH');
    expect(within(dialog).getByLabelText('Reference (optional)')).toBeInTheDocument();
  });

  it('Mark paid stores the picked day as that local day', async () => {
    db.tables = payoutTables();
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(rowBoxes()).toHaveLength(3));
    fireEvent.click(screen.getByRole('checkbox', { name: /Bravo.*BK-00201/ }));
    fireEvent.click(screen.getByRole('button', { name: /Mark 1 paid/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Payout date'), { target: { value: '2026-11-30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(db.rpc).toHaveLength(1));
    expect(localDay(new Date(db.rpc[0].args.p_paid_at as string))).toBe('2026-11-30');
  });

  it('Void: the reason', async () => {
    db.tables = payoutTables();
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(rowBoxes()).toHaveLength(3));
    fireEvent.keyDown(screen.getByRole('button', { name: /Actions for payout to Bravo.*BK-00201/ }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: /Void/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Void payout' });
    expect(within(dialog).getByLabelText('Reason')).toBeInTheDocument();
  });

  it('Add expense: all seven fields; Type reads "Maintenance", not the stored key (fable-B R11-3)', async () => {
    render(<AddExpenseDialog open onOpenChange={() => undefined} onCreated={() => undefined} />);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Type')).toHaveTextContent('Maintenance');
    expect(within(dialog).getByLabelText('Type')).not.toHaveTextContent('maintenance');
    expect(within(dialog).getByLabelText('Amount (USD)')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Date')).toHaveValue(localDay(new Date()));
    expect(within(dialog).getByLabelText(/^Vehicle/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Vendor')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Notes')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Receipt (optional)')).toBeInTheDocument();
  });

  it('Recurring expense: all seven fields; Type reads "Insurance"', async () => {
    render(<RecurringTemplateDialog open onOpenChange={() => undefined} onSaved={() => undefined} />);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Name')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Type')).toHaveTextContent('Insurance');
    expect(within(dialog).getByLabelText('Amount')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Vendor (optional)')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Cadence')).toHaveTextContent('Monthly');
    expect(within(dialog).getByLabelText('Next run')).toHaveValue(localDay(new Date()));
    expect(within(dialog).getByLabelText(/^Vehicle/)).toBeInTheDocument();
  });

  it('Partner: payout method and the Active switch', async () => {
    render(<PartnerDialog open onOpenChange={() => undefined} />);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Payout method')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Active')).toHaveAttribute('role', 'switch');
  });
});

describe('Deposits: a deposit held over 7 days is listed once (sonnet-B R11-3)', () => {
  const tables = (periodToo: boolean) => ({
    deposit_ledger: [
      { booking_id: 'bk-7', customer_name: 'Customer Seven', deposit_held: 1500, security_deposit_status: 'held', start_date: '2026-12-10', end_date: '2026-12-12', booking_status: 'confirmed' },
      ...(periodToo
        ? [{ booking_id: 'bk-1', customer_name: 'Customer One', deposit_held: 500, security_deposit_status: 'released', start_date: '2026-12-02', end_date: '2026-12-04', booking_status: 'completed' }]
        : []),
    ],
    payments: [{ id: 'pay-7', booking_id: 'bk-7', payment_type: 'deposit', payment_status: 'held', transaction_date: '2026-11-01T10:00:00Z' }],
    bookings: [
      { id: 'bk-7', vehicle_id: 'car-1', booking_source: 'direct' },
      { id: 'bk-1', vehicle_id: 'car-1', booking_source: 'direct' },
    ],
    vehicles: [{ id: 'car-1', location_id: null }],
  });

  it('in the held group only, even when its booking overlaps the period', async () => {
    db.tables = tables(true);
    render(<DepositLedgerTab />);
    const group = await screen.findByRole('region', { name: /Held over 7 days/ });
    expect(within(group).getByText('Customer Seven')).toBeInTheDocument();
    expect(screen.getAllByText('Customer Seven')).toHaveLength(1);
    expect(screen.getByText('Customer One')).toBeInTheDocument();
  });

  it('when every deposit of the period is held, the period says so instead of "match these filters"', async () => {
    db.tables = tables(false);
    render(<DepositLedgerTab />);
    await screen.findByRole('region', { name: /Held over 7 days/ });
    expect(screen.getAllByText('Customer Seven')).toHaveLength(1);
    expect(screen.getByText('No other deposits in this period.')).toBeInTheDocument();
    expect(screen.queryByText('No deposits match these filters.')).toBeNull();
  });
});

describe('Margin filters: a custom range ends at the end of its "To" day (sonnet-B R11-1)', () => {
  it('setRange keeps whole days; switching to Custom range ends at the end of the shown day', async () => {
    const actual = await vi.importActual<typeof import('@/components/margin/MarginFiltersContext')>(
      '@/components/margin/MarginFiltersContext',
    );
    const wrapper = ({ children }: { children: ReactNode }) => <actual.MarginFiltersProvider>{children}</actual.MarginFiltersProvider>;
    const { result } = renderHook(() => actual.useMarginFilters(), { wrapper });

    act(() => result.current.setPreset('custom'));
    expect(result.current.end.getHours()).toBe(23);
    expect(result.current.end.getMilliseconds()).toBe(999);

    act(() => result.current.setRange(new Date(2026, 11, 1, 9, 0), new Date(2026, 11, 31, 0, 0), 'custom'));
    expect(result.current.start).toEqual(new Date(2026, 11, 1, 0, 0, 0, 0));
    expect(result.current.end).toEqual(new Date(2026, 11, 31, 23, 59, 59, 999));
  });
});
