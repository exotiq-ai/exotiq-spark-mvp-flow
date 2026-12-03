import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  bookingInScope,
  expenseInScope,
  marginSummary,
  payoutInScope,
  sourceMatches,
  sumOverhead,
} from '@/lib/marginSummary';
import { MarginDataProvider, useMarginData } from '@/components/margin/useMarginData';
import { ExpensesTab } from '@/components/margin/ExpensesTab';
import { DepositLedgerTab } from '@/components/margin/DepositLedgerTab';
import { MarginActionStrip } from '@/components/margin/MarginActionStrip';

// Council round 9 → 10, area B. fable-B R9-1: on Expenses and Deposits the Locations, Vehicles and Sources
// filters narrowed the summary but not the list under it. One scope rule (src/lib/marginSummary.ts) now decides
// both. fable-B R9-4: the attention strip's "pending, all periods" figure is all-time and unfiltered.

vi.mock('@/hooks/use-mobile', () => ({ useIsDesktop: () => true, useIsMobile: () => false }));

const db = vi.hoisted(() => ({ tables: {} as Record<string, unknown[]> }));
vi.mock('@/integrations/supabase/client', () => {
  const chain = (table: string) => {
    const rows = db.tables[table] ?? [];
    const result = { data: rows, count: rows.length, error: null };
    const query: Record<string, unknown> = {};
    for (const step of ['select', 'eq', 'in', 'order', 'lte', 'gte', 'neq', 'is', 'limit', 'or']) query[step] = () => query;
    query.then = (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve);
    return query;
  };
  return { supabase: { from: (table: string) => chain(table) } };
});
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
const filters = vi.hoisted(() => ({
  start: new Date('2026-12-01T00:00:00Z'),
  end: new Date('2026-12-31T00:00:00Z'),
  preset: 'this_month',
  locationIds: [] as string[],
  vehicleIds: [] as string[],
  sources: [] as string[],
}));
vi.mock('@/components/margin/MarginFiltersContext', () => ({ useMarginFilters: () => filters }));
vi.mock('@/components/margin/AddExpenseDialog', () => ({ AddExpenseDialog: () => null }));
vi.mock('@/components/margin/RecurringTemplatesTab', () => ({ RecurringTemplatesTab: () => null }));

const MAP = { 'car-1': 'loc-a', 'car-2': 'loc-b' };
const NONE = { locationIds: [], vehicleIds: [], sources: [] };

const VEHICLES = [
  { id: 'car-1', make: 'Example', model: 'One', location_id: 'loc-a' },
  { id: 'car-2', make: 'Example', model: 'Two', location_id: 'loc-b' },
];
const EXPENSES = [
  { id: 'exp-1', vehicle_id: 'car-1', location_id: null, expense_type: 'fuel', amount: 100, expense_date: '2026-12-03', source_module: 'manual', vendor: 'Pump A', notes: null, status: 'confirmed' },
  { id: 'exp-2', vehicle_id: 'car-2', location_id: null, expense_type: 'tires', amount: 200, expense_date: '2026-12-04', source_module: 'manual', vendor: 'Shop B', notes: null, status: 'confirmed' },
  { id: 'exp-3', vehicle_id: null, location_id: 'loc-a', expense_type: 'rent', amount: 50, expense_date: '2026-12-05', source_module: 'manual', vendor: 'Landlord C', notes: null, status: 'confirmed' },
  { id: 'exp-4', vehicle_id: null, location_id: null, expense_type: 'software', amount: 30, expense_date: '2026-12-06', source_module: 'manual', vendor: 'Vendor D', notes: null, status: 'confirmed' },
];

beforeEach(() => {
  filters.locationIds = [];
  filters.vehicleIds = [];
  filters.sources = [];
  db.tables = {};
});

describe('one scope rule for the summary and the lists (fable-B R9-1)', () => {
  it('a booking follows vehicle, location (through its vehicle) and source', () => {
    const b = { vehicle_id: 'car-1', booking_source: 'drive_exotiq' };
    expect(bookingInScope(b, NONE, MAP)).toBe(true);
    expect(bookingInScope(b, { ...NONE, vehicleIds: ['car-2'] }, MAP)).toBe(false);
    expect(bookingInScope(b, { ...NONE, locationIds: ['loc-a'] }, MAP)).toBe(true);
    expect(bookingInScope(b, { ...NONE, sources: ['marketplace'] }, MAP)).toBe(true);
    expect(bookingInScope(b, { ...NONE, sources: ['direct'] }, MAP)).toBe(false);
    // A booking with no car is outside any vehicle or location filter.
    expect(bookingInScope({ vehicle_id: null, booking_source: null }, { ...NONE, vehicleIds: ['car-1'] }, MAP)).toBe(false);
    expect(sourceMatches(null, ['direct'])).toBe(true);
  });

  it('an expense has no source: the source filter keeps every expense; an overhead row keeps its own location', () => {
    expect(expenseInScope(EXPENSES[0], { ...NONE, sources: ['marketplace'] }, MAP)).toBe(true);
    expect(expenseInScope(EXPENSES[2], { ...NONE, locationIds: ['loc-a'] }, MAP)).toBe(true);
    expect(expenseInScope(EXPENSES[2], { ...NONE, vehicleIds: ['car-1'] }, MAP)).toBe(false);
    expect(expenseInScope(EXPENSES[3], { ...NONE, locationIds: ['loc-a'] }, MAP)).toBe(false);
  });

  it('a payout follows vehicle and location', () => {
    expect(payoutInScope({ vehicle_id: 'car-2' }, { ...NONE, locationIds: ['loc-a'] }, MAP)).toBe(false);
    expect(payoutInScope({ vehicle_id: 'car-2' }, { ...NONE, locationIds: ['loc-b'] }, MAP)).toBe(true);
  });
});

/** The summary's expense total for the current filters, printed beside the list under test. */
function SummaryProbe() {
  const { loading, expenses, bookings, payments, payouts, pendingPayouts } = useMarginData();
  if (loading) return null;
  const s = marginSummary({ bookings, payments, expenses, payouts, pendingPayouts });
  return <output data-testid="summary-expenses">{(s.vehicleExpenses + sumOverhead(expenses)).toFixed(2)}</output>;
}

function renderExpenses() {
  return render(
    <MemoryRouter>
      <MarginDataProvider>
        <SummaryProbe />
        <ExpensesTab />
      </MarginDataProvider>
    </MemoryRouter>,
  );
}

/** The list's own total: the sum of its Amount cells. */
function listTotal(): number {
  const rows = screen.getAllByRole('row').slice(1);
  return rows.reduce((s, r) => {
    const cells = within(r).getAllByRole('cell');
    return s + Number(cells[cells.length - 1].textContent?.replace(/[^0-9.]/g, '') ?? 0);
  }, 0);
}

describe('Margin → Expenses: the list follows the filters the summary follows', () => {
  it.each([
    ['a vehicle', { vehicleIds: ['car-1'] }, ['Pump A'], 100],
    ['a location', { locationIds: ['loc-a'] }, ['Pump A', 'Landlord C'], 150],
    ['a source (expenses have none, so all stay)', { sources: ['marketplace'] }, ['Pump A', 'Shop B', 'Landlord C', 'Vendor D'], 380],
  ])('with %s chosen, the list rows and the summary total agree', async (_name, chosen, vendors, total) => {
    Object.assign(filters, chosen);
    db.tables = { vehicles: VEHICLES, vehicle_expenses: EXPENSES, bookings: [], partner_payouts: [] };
    renderExpenses();
    const summary = await screen.findByTestId('summary-expenses');
    await waitFor(() => expect(screen.getAllByRole('row').length).toBe(vendors.length + 1));
    for (const v of vendors) expect(screen.getByText(v)).toBeInTheDocument();
    expect(listTotal()).toBe(total);
    expect(Number(summary.textContent)).toBe(total);
    // The count beside the heading is the filtered count.
    expect(screen.getByText('Logged in this period').parentElement).toHaveTextContent(String(vendors.length));
  });
});

describe('Margin → Deposits: the ledger follows the booking rule of the summary', () => {
  const setUp = () => {
    db.tables = {
      deposit_ledger: [
        { booking_id: 'bk-1', customer_name: 'Customer One', deposit_held: 500, security_deposit_status: 'held', start_date: '2026-12-02', end_date: '2026-12-04', booking_status: 'confirmed' },
        { booking_id: 'bk-2', customer_name: 'Customer Two', deposit_held: 700, security_deposit_status: 'held', start_date: '2026-12-05', end_date: '2026-12-07', booking_status: 'confirmed' },
        { booking_id: 'bk-3', customer_name: 'Customer Three', deposit_held: 900, security_deposit_status: 'held', start_date: '2026-12-08', end_date: '2026-12-09', booking_status: 'confirmed' },
      ],
      bookings: [
        { id: 'bk-1', vehicle_id: 'car-1', booking_source: 'direct' },
        { id: 'bk-2', vehicle_id: 'car-2', booking_source: 'drive_exotiq' },
        { id: 'bk-3', vehicle_id: null, booking_source: 'direct' },
      ],
      vehicles: VEHICLES,
    };
  };

  it('nothing chosen: every deposit', async () => {
    setUp();
    render(<DepositLedgerTab />);
    expect(await screen.findByText('Customer One')).toBeInTheDocument();
    expect(screen.getByText('Customer Two')).toBeInTheDocument();
    expect(screen.getByText('Customer Three')).toBeInTheDocument();
  });

  it.each([
    ['a vehicle', { vehicleIds: ['car-2'] }, ['Customer Two']],
    ['a location', { locationIds: ['loc-a'] }, ['Customer One']],
    ['a source', { sources: ['marketplace'] }, ['Customer Two']],
  ])('with %s chosen, only the deposits of bookings the summary counts', async (_name, chosen, shown) => {
    Object.assign(filters, chosen);
    setUp();
    render(<DepositLedgerTab />);
    await waitFor(() => expect(screen.getAllByRole('row').length).toBe(shown.length + 1));
    for (const name of ['Customer One', 'Customer Two', 'Customer Three']) {
      if (shown.includes(name)) expect(screen.getByText(name)).toBeInTheDocument();
      else expect(screen.queryByText(name)).toBeNull();
    }
  });

  it('with a filter chosen and nothing left, the empty line shows', async () => {
    filters.vehicleIds = ['car-9'];
    setUp();
    render(<DepositLedgerTab />);
    // Round 11 (opus-B R10-2): the period has deposits, so the line names the filters, not the period.
    expect(await screen.findByText('No deposits match these filters.')).toBeInTheDocument();
  });
});

describe('the attention strip: pending payouts are all-time and unfiltered (fable-B R9-4)', () => {
  it('with a vehicle chosen that owes nothing, the strip still shows the team total', async () => {
    filters.vehicleIds = ['car-1'];
    db.tables = {
      vehicles: VEHICLES,
      bookings: [],
      vehicle_expenses: [],
      payments: [],
      partner_payouts: [
        { id: 'po-1', vehicle_id: 'car-2', partner_id: 'p-1', status: 'pending', net_to_partner: 1200, paid_at: null, created_at: '2026-10-01T00:00:00Z' },
        { id: 'po-2', vehicle_id: 'car-2', partner_id: 'p-1', status: 'scheduled', net_to_partner: 300.5, paid_at: null, created_at: '2026-11-01T00:00:00Z' },
      ],
    };
    render(
      <MarginDataProvider>
        <MarginActionStrip onNavigate={() => undefined} activeTab="partners" />
      </MarginDataProvider>,
    );
    expect(await screen.findByText('$1,500.50 in partner payouts')).toBeInTheDocument();
    expect(screen.getByText('2 pending, all periods')).toBeInTheDocument();
  });
});
