import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { PartnerPayoutsTab } from '@/components/margin/PartnerPayoutsTab';
import { PartnersTab } from '@/components/margin/PartnersTab';
import MarginEnhanced from '@/components/dashboard/MarginEnhanced';
import { EventImpactOverview } from '@/components/dashboard/EventImpactOverview';
import type { ImpactEvent } from '@/lib/eventImpact';

// Council round 6 → 7, area B, rendered at phone structure: the flagged payout row keeps its names whole,
// Margin's tab bar sits in one place on every tab, Partners' detail lines never end on a dot, Vault's search
// fields fit a phone, Verification has one filter (its rail), and the attendance note opens on tap.

const screenIs = vi.hoisted(() => ({ desktop: false }));
vi.mock('@/hooks/use-mobile', () => ({
  useIsDesktop: () => screenIs.desktop,
  useIsMobile: () => !screenIs.desktop,
}));

const db = vi.hoisted(() => ({ tables: {} as Record<string, unknown[]> }));
vi.mock('@/integrations/supabase/client', () => {
  const chain = (table: string) => {
    const result = { data: db.tables[table] ?? [], error: null, count: 0 };
    const query: Record<string, unknown> = {};
    for (const step of ['select', 'eq', 'in', 'order', 'lte', 'gte', 'neq', 'is', 'limit']) query[step] = () => query;
    query.then = (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve);
    return query;
  };
  const channel: Record<string, unknown> = {};
  channel.on = () => channel;
  channel.subscribe = () => channel;
  return {
    supabase: {
      from: (table: string) => chain(table),
      rpc: async () => ({ error: null }),
      channel: () => channel,
      removeChannel: () => undefined,
      functions: { invoke: async () => ({ data: null, error: null }) },
    },
  };
});
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ isOwnerOrAdmin: true, isManagerOrHigher: true, loading: false }) }));
const period = vi.hoisted(() => ({ start: new Date('2026-12-01T00:00:00Z'), end: new Date('2026-12-31T00:00:00Z') }));
vi.mock('@/components/margin/MarginFiltersContext', () => ({
  useMarginFilters: () => period,
  MarginFiltersProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
const partners = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock('@/hooks/usePartners', () => ({
  usePartners: () => ({ partners: partners.rows, loading: false, deactivate: async () => undefined }),
}));
vi.mock('@/components/margin/PartnerDialog', () => ({ PartnerDialog: () => null }));
vi.mock('@/components/margin/PartnerStatementDrawer', () => ({ PartnerStatementDrawer: () => null }));
vi.mock('@/components/margin/useMarginData', async () => {
  const rules = await vi.importActual<typeof import('@/lib/marginSummary')>('@/lib/marginSummary');
  return {
    ...rules,
    useMarginData: () => ({ loading: false, bookings: [], expenses: [], payouts: [], pendingPayouts: [] }),
    MarginDataProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  };
});
// Margin's page shell is under test; its parts are stand-ins.
vi.mock('@/components/margin/MarginFilterBar', () => ({ MarginFilterBar: () => <div data-testid="filter-bar" /> }));
vi.mock('@/components/margin/MarginMobileFilterSheet', () => ({ MarginMobileFilterSheet: () => <div data-testid="filter-bar" /> }));
vi.mock('@/components/margin/MarginPeriodSummary', () => ({
  MarginPeriodSummary: () => <div data-testid="period-summary" />,
  MarginCharts: () => null,
}));
vi.mock('@/components/margin/MarginActionStrip', () => ({ MarginActionStrip: () => <div data-testid="attention-strip" /> }));
vi.mock('@/components/margin/VehiclePnLTable', () => ({ VehiclePnLTable: () => null }));
vi.mock('@/components/margin/ExpensesTab', () => ({ ExpensesTab: () => null }));
vi.mock('@/components/margin/ReviewTab', () => ({ ReviewTab: () => null }));
vi.mock('@/components/margin/DepositLedgerTab', () => ({ DepositLedgerTab: () => null }));

beforeEach(() => {
  screenIs.desktop = false;
  db.tables = {};
  partners.rows = [];
});

const payout = (i: number, flagged: boolean) => ({
  id: `p${i}`,
  booking_id: `booking-${i}`,
  partner_id: 'partner-1',
  vehicle_id: 'vehicle-1',
  gross_rental_base: 1000,
  platform_fee_amount: 100,
  net_after_fee: 900,
  net_to_partner: 3832,
  split_type: 'percentage',
  split_value_snapshot: 50,
  operator_adjustments: 0,
  status: 'pending',
  paid_at: null,
  created_at: '2026-07-23T12:00:00Z',
  payout_reference: null,
  payout_method: null,
  void_reason: null,
  voided_at: null,
  reconcile_flag: flagged,
  reconcile_note: null,
});

describe('Margin → Payouts on a phone: a flagged row keeps its names whole (R6-1, all three reviewers)', () => {
  it('"Check amount" is its own line under the facts, never in the narrow amount column', async () => {
    db.tables = {
      partner_payouts: [payout(1, false), payout(2, true)],
      vehicle_partners: [{ id: 'partner-1', name: 'Velocity Example Partners' }],
      vehicles: [{ id: 'vehicle-1', make: 'Ferrari', model: 'SF90 Stradale', name: null }],
      bookings: [],
    };
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    const [plain, flagged] = screen.getAllByRole('listitem');

    // The amount column holds the figure and the badge only, on every row.
    for (const row of [plain, flagged]) {
      const amountColumn = within(row).getByTestId('payout-amount-column');
      expect(within(amountColumn).getByText('Pending')).toBeInTheDocument();
      expect(within(amountColumn).queryByText('Check amount')).toBeNull();
    }
    const flag = within(flagged).getByTestId('payout-check-flag');
    expect(flag).toHaveTextContent('Check amount');
    // It sits in the same column as the partner and car, after the "Created" line.
    const facts = within(flagged).getByText('Velocity Example Partners').parentElement as HTMLElement;
    expect(facts.contains(flag)).toBe(true);
    expect(within(plain).queryByTestId('payout-check-flag')).toBeNull();
    // Names break between words, never inside "SF90".
    expect(within(flagged).getByText('Velocity Example Partners').className).not.toContain('overflow-wrap:anywhere');
  });

  it('the desktop table still shows the word beside the status', async () => {
    screenIs.desktop = true;
    db.tables = {
      partner_payouts: [payout(2, true)],
      vehicle_partners: [{ id: 'partner-1', name: 'Velocity Example Partners' }],
      vehicles: [{ id: 'vehicle-1', make: 'Ferrari', model: 'SF90 Stradale', name: null }],
      bookings: [],
    };
    render(<PartnerPayoutsTab />);
    await waitFor(() => expect(screen.getByText('Check amount')).toBeInTheDocument());
  });
});

describe('Margin → Partners on a phone: detail lines through the shared list (fable-B R6-6)', () => {
  it('no hand-built " · " join that can leave a dot at a line end', async () => {
    partners.rows = [
      { id: 'partner-1', name: 'Velocity Example Partners', email: 'pay@velocity.example', phone: null, payout_method: 'ach', is_active: true },
      { id: 'partner-2', name: 'Harbor Fleet Co', email: null, phone: null, payout_method: null, is_active: true },
    ];
    db.tables = {
      vehicles: [{ id: 'vehicle-1', partner_id: 'partner-1' }, { id: 'vehicle-2', partner_id: 'partner-1' }],
      partner_payouts: [{ partner_id: 'partner-1', net_to_partner: 300, status: 'pending' }],
    };
    render(<PartnersTab />);
    await waitFor(() => expect(screen.getByText(/\$300\.00 outstanding/)).toBeInTheDocument());
    const first = screen.getByText('Velocity Example Partners').closest('li') as HTMLElement;
    const second = screen.getByText('Harbor Fleet Co').closest('li') as HTMLElement;
    const lists = first.querySelectorAll('[data-inline-list]');
    expect(lists).toHaveLength(2);
    expect(lists[1].textContent).not.toContain('·');
    expect(within(first).getByText('2 vehicles')).toBeInTheDocument();
    expect(within(first).getByText('$0.00 paid')).toBeInTheDocument();
    expect(within(first).getByText('ACH')).toBeInTheDocument();
    expect(within(second).getByText('No contact details')).toBeInTheDocument();
  });
});

describe('Margin page: the tab bar comes straight after the header on every tab (fable-B R6-3, R6-5; opus-B R6-2)', () => {
  const renderOn = (tab: string) =>
    render(
      <MemoryRouter initialEntries={[`/dashboard/margin?tab=${tab}`]}>
        <MarginEnhanced />
      </MemoryRouter>,
    );
  const nothingBetweenHeaderAndTabs = () => {
    const tablist = screen.getByRole('tablist');
    const heading = screen.getByRole('heading', { level: 1, name: 'Margin' });
    for (const id of ['period-summary', 'attention-strip']) {
      const el = screen.queryByTestId(id);
      if (el) {
        // Each sits after the tab bar in the page.
        expect(tablist.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
    }
    expect(heading.compareDocumentPosition(tablist) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  };

  it.each(['vehicles', 'expenses', 'review', 'deposits'])('%s: the period summary is inside the open tab', (tab) => {
    renderOn(tab);
    nothingBetweenHeaderAndTabs();
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByTestId('period-summary')).toBeInTheDocument();
    expect(screen.getByTestId('filter-bar')).toBeInTheDocument();
    expect(screen.queryByTestId('margin-all-periods')).toBeNull();
  });

  it.each(['partners', 'payouts'])('%s: no period summary, and one line instead of filters that do nothing', (tab) => {
    renderOn(tab);
    nothingBetweenHeaderAndTabs();
    expect(screen.queryByTestId('period-summary')).toBeNull();
    expect(screen.queryByTestId('filter-bar')).toBeNull();
    expect(screen.getByTestId('margin-all-periods')).toHaveTextContent('Partners and payouts cover all periods.');
    // It sits in the same reserved row as the filters (round 7: one fixed row height, council8BScreens).
    expect(screen.getByTestId('margin-controls-row').contains(screen.getByTestId('margin-all-periods'))).toBe(true);
  });

  it('the attention strip is mounted once, under the bar, whichever tab is open', () => {
    renderOn('payouts');
    expect(screen.getAllByTestId('attention-strip')).toHaveLength(1);
    expect(within(screen.getByRole('tabpanel')).queryByTestId('attention-strip')).toBeNull();
  });
});

describe('Demand forecast: the attendance note opens on tap and keyboard (opus-B R6-5)', () => {
  const days = Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-0${i + 2}`, demand: 50 }));
  const facts = { yoyChange: null, momChange: null, avgBookingDuration: '3 days' };
  const notable: ImpactEvent = {
    id: 'e2',
    name: 'Boat Show',
    date: '2026-12-02',
    category: 'festival',
    attendance: 19600,
    attendanceBasis: 'capacity',
    impactScore: 40,
    tier: 'notable',
    evidence: 'listed',
    segmentImpact: { exotic: 1.1, sports: 1.1, luxury: 1.05, suv: 1.0 },
  } as ImpactEvent;

  it('the figure is a button whose popover says it is the venue capacity', async () => {
    render(<EventImpactOverview events={[notable]} segmentMultipliers={null} days={days} loading={false} facts={facts} />);
    const button = screen.getAllByRole('button', { name: /what this number is$/ })[0];
    expect(button.className).toContain('link-hit');
    fireEvent.click(button);
    expect(await screen.findByText(/venue's capacity, approximate; actual turnout may be lower/)).toBeInTheDocument();
  });
});
