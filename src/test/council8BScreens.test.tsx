import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { PartnersTab } from '@/components/margin/PartnersTab';
import MarginEnhanced from '@/components/dashboard/MarginEnhanced';
import { ModuleHeader } from '@/components/dashboard/ModuleHeader';

// Council round 7 → 8, area B: Margin's header is one fixed layout on every tab at every width, its description
// is true on every tab, the Partners table never clips its actions, and an empty P&L has no dead CSV button.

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
  const real = await vi.importActual<typeof import('@/components/margin/useMarginData')>('@/components/margin/useMarginData');
  return {
    ...real,
    useMarginData: () => ({ loading: false, error: null, bookings: [], expenses: [], payouts: [], pendingPayouts: [] }),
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
vi.mock('@/components/margin/ExpensesTab', () => ({ ExpensesTab: () => null }));
vi.mock('@/components/margin/ReviewTab', () => ({ ReviewTab: () => null }));
vi.mock('@/components/margin/DepositLedgerTab', () => ({ DepositLedgerTab: () => null }));
vi.mock('@/components/margin/PartnerPayoutsTab', () => ({ PartnerPayoutsTab: () => null }));

beforeEach(() => {
  screenIs.desktop = false;
  db.tables = {};
  partners.rows = [];
});

const TABS = ['vehicles', 'expenses', 'review', 'partners', 'payouts', 'deposits'];

const renderOn = (tab: string) =>
  render(
    <MemoryRouter initialEntries={[`/dashboard/margin?tab=${tab}`]}>
      <MarginEnhanced />
    </MemoryRouter>,
  );

/** The header's whole structure and classes, with the contents of the controls row left out. */
const headerShape = () => {
  const header = document.querySelector('header') as HTMLElement;
  const copy = header.cloneNode(true) as HTMLElement;
  const row = copy.querySelector('[data-testid="margin-controls-row"]') as HTMLElement;
  row.innerHTML = '';
  return copy.outerHTML;
};

describe('Margin header: one fixed layout on all six tabs (fable-B R7-1, R7-2; sonnet-B R7-1)', () => {
  it.each([false, true])('desktop=%s: the header is identical on every tab, controls aside', (desktop) => {
    screenIs.desktop = desktop;
    const shapes = TABS.map((tab) => {
      const { unmount } = renderOn(tab);
      const shape = headerShape();
      unmount();
      return shape;
    });
    for (const shape of shapes) expect(shape).toBe(shapes[0]);
  });

  it.each(TABS)('%s: the controls take a row of their own, one fixed height, never wrapping', (tab) => {
    screenIs.desktop = true;
    renderOn(tab);
    const row = screen.getByTestId('margin-controls-row');
    expect(row.className).toContain('h-10');
    expect(row.className).toContain('md:h-11');
    expect(row.className).not.toContain('flex-wrap');
    expect(row.className).not.toMatch(/min-h-/);
    // The wrapper ModuleHeader puts around it fills the line, so it is never beside the title.
    expect((row.parentElement as HTMLElement).className).toContain('basis-full');
    // One description, true on every tab.
    expect(screen.getByText('Where the money went.')).toBeInTheDocument();
    expect(screen.queryByText(/Filter by date/)).toBeNull();
  });

  it('the all-periods line never wraps to a second line', () => {
    renderOn('partners');
    expect(screen.getByTestId('margin-all-periods').className).toContain('truncate');
  });
});

describe('ModuleHeader: other modules keep their header exactly as before', () => {
  it('without controlsBelow the controls wrapper is unchanged', () => {
    const { container } = render(
      <ModuleHeader title="Pulse" description="A sentence.">
        <span>status</span>
      </ModuleHeader>,
    );
    const header = container.querySelector('header') as HTMLElement;
    expect(header.className).toBe('flex flex-wrap items-end justify-between gap-x-6 gap-y-3');
    expect((header.lastElementChild as HTMLElement).className).toBe('min-w-0 max-w-full');
  });

  it('with controlsBelow the wrapper takes the full line', () => {
    const { container } = render(
      <ModuleHeader title="Margin" controlsBelow>
        <span>filters</span>
      </ModuleHeader>,
    );
    expect(((container.querySelector('header') as HTMLElement).lastElementChild as HTMLElement).className).toBe(
      'min-w-0 max-w-full basis-full',
    );
  });
});

describe('Margin → Partners at desktop: the actions column never clips (opus-B R7-1)', () => {
  it('Edit and Deactivate sit in a narrow column pinned to the right edge; long contacts truncate', async () => {
    screenIs.desktop = true;
    partners.rows = [
      { id: 'partner-1', name: 'Example Private Owner With A Long Name', email: 'a.very.long.contact.address@example.com', phone: null, payout_method: 'wire', is_active: true },
    ];
    db.tables = { vehicles: [], partner_payouts: [] };
    render(<PartnersTab />);
    const deactivate = await screen.findByRole('button', { name: 'Deactivate partner Example Private Owner With A Long Name' });
    const cell = deactivate.closest('td') as HTMLElement;
    for (const c of ['sticky', 'right-0', 'w-px', 'bg-card']) expect(cell.className).toContain(c);
    expect(within(cell).getByRole('button', { name: /^Edit partner/ })).toBeInTheDocument();
    const head = screen.getByText('Actions').closest('th') as HTMLElement;
    expect(head.className).toContain('sticky');
    // Round 10: the contact is in the second line under the name below 2xl and in its column from 2xl; both truncate.
    const contacts = screen.getAllByText('a.very.long.contact.address@example.com');
    expect(contacts).toHaveLength(2);
    for (const contact of contacts) {
      expect(contact.className).toContain('truncate');
      expect(contact.getAttribute('title')).toBe('a.very.long.contact.address@example.com');
    }
  });

  it('the name column takes the free space and truncates only when there is none (fable-B R8-2)', async () => {
    screenIs.desktop = true;
    partners.rows = [
      { id: 'partner-1', name: 'Example Partner (Private Owner)', email: 'owner@example.com', phone: null, payout_method: 'wire', is_active: true },
    ];
    db.tables = { vehicles: [], partner_payouts: [] };
    render(<PartnersTab />);
    const open = await screen.findByRole('button', { name: 'Open statement for Example Partner (Private Owner)' });
    const cell = open.closest('td') as HTMLElement;
    // No fixed rem cap: the cell fills what the other columns leave, with a floor, and the name still truncates.
    expect(cell.className).not.toMatch(/max-w-\[\d+(\.\d+)?rem\]/);
    for (const c of ['w-full', 'max-w-0', 'min-w-[10rem]']) expect(cell.className).toContain(c);
    expect(open.className).toContain('truncate');
    expect(open.getAttribute('title')).toBe('Example Partner (Private Owner)');
    // Round 10 (fable-B R9-2, R9-3): the contact column has no fixed cap; from 2xl it shares the spare width
    // with the name, and below 2xl it is the line under the name. The actions stay pinned.
    const contactColumn = screen.getAllByText('owner@example.com').map((el) => el.closest('td') as HTMLElement).find((td) => td !== cell) as HTMLElement;
    expect(contactColumn.className).not.toContain('max-w-[13rem]');
    expect(contactColumn.className).toContain('2xl:w-[45%]');
    expect(cell.className).toContain('2xl:w-[55%]');
    const actions = screen.getByRole('button', { name: /^Deactivate partner/ }).closest('td') as HTMLElement;
    expect(actions.className).toContain('sticky');
  });
});

describe('Margin → Per-vehicle P&L: no disabled CSV button on an empty period (sonnet-B taste)', () => {
  it('an empty period shows its one line and no CSV button', async () => {
    screenIs.desktop = true;
    renderOn('vehicles');
    expect(await screen.findByText(/No vehicle activity in this period/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /CSV/ })).toBeNull();
  });
});
