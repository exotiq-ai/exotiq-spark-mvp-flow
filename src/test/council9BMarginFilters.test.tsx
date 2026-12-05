import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import MarginEnhanced from '@/components/dashboard/MarginEnhanced';
import { MARGIN_INLINE_FILTERS_MIN_WIDTH, marginFiltersFitInline } from '@/components/margin/marginFilterFit';

// Council round 8 → 9, area B (fable-B R8-1): Margin's controls row has one fixed height and never wraps, so the
// inline filter bar is shown only where its widest state fits; anywhere narrower the row holds the "Filters"
// button and sheet, which names how many filters are in use and the period. Nothing is ever pushed off the edge.

const screenIs = vi.hoisted(() => ({ mobile: false }));
vi.mock('@/hooks/use-mobile', () => ({
  useIsDesktop: () => !screenIs.mobile,
  useIsMobile: () => screenIs.mobile,
}));

vi.mock('@/integrations/supabase/client', () => {
  const chain = () => {
    const result = { data: [], error: null, count: 0 };
    const query: Record<string, unknown> = {};
    for (const step of ['select', 'eq', 'in', 'order', 'lte', 'gte', 'neq', 'is', 'limit']) query[step] = () => query;
    query.then = (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve);
    return query;
  };
  return { supabase: { from: () => chain() } };
});
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ isOwnerOrAdmin: true, isManagerOrHigher: true, loading: false }) }));

const filters = vi.hoisted(() => ({
  start: new Date('2026-12-01T12:00:00Z'),
  end: new Date('2026-12-31T12:00:00Z'),
  preset: 'this_month' as string,
  locationIds: [] as string[],
  vehicleIds: [] as string[],
  sources: [] as string[],
  setRange: () => undefined,
  setPreset: () => undefined,
  setLocationIds: () => undefined,
  setVehicleIds: () => undefined,
  setSources: () => undefined,
  reset: () => undefined,
}));
vi.mock('@/components/margin/MarginFiltersContext', () => ({
  useMarginFilters: () => filters,
  MarginFiltersProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  SOURCE_OPTIONS: [{ value: 'direct', label: 'Direct' }],
}));
vi.mock('@/components/margin/useMarginData', () => ({
  useMarginData: () => ({ loading: false, error: null, bookings: [], expenses: [], payouts: [], pendingPayouts: [] }),
  MarginDataProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
// The page shell and its filter controls are under test; the tab bodies are stand-ins.
vi.mock('@/components/margin/MarginPeriodSummary', () => ({ MarginPeriodSummary: () => null, MarginCharts: () => null }));
vi.mock('@/components/margin/MarginActionStrip', () => ({ MarginActionStrip: () => null }));
vi.mock('@/components/margin/VehiclePnLTable', () => ({ VehiclePnLTable: () => null }));
vi.mock('@/components/margin/ExpensesTab', () => ({ ExpensesTab: () => null }));
vi.mock('@/components/margin/ReviewTab', () => ({ ReviewTab: () => null }));
vi.mock('@/components/margin/DepositLedgerTab', () => ({ DepositLedgerTab: () => null }));
vi.mock('@/components/margin/PartnerPayoutsTab', () => ({ PartnerPayoutsTab: () => null }));
vi.mock('@/components/margin/PartnersTab', () => ({ PartnersTab: () => null }));

/** Every element reports this width, as the controls row would at a given page width. */
const pageWidth = (width: number) => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width, height: 44, top: 0, left: 0, right: width, bottom: 44, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
};

beforeEach(() => {
  screenIs.mobile = false;
  filters.preset = 'this_month';
  filters.locationIds = [];
  filters.vehicleIds = [];
  filters.sources = [];
});
afterEach(() => vi.restoreAllMocks());

const renderOn = (tab: string) =>
  render(
    <MemoryRouter initialEntries={[`/dashboard/margin?tab=${tab}`]}>
      <MarginEnhanced />
    </MemoryRouter>,
  );

const TABS = ['vehicles', 'expenses', 'review', 'partners', 'payouts', 'deposits'];
const PERIOD_TABS = ['vehicles', 'expenses', 'review', 'deposits'];

describe('the inline bar is shown only where its widest state fits (fable-B R8-1)', () => {
  it('the threshold holds the widest state: custom range, three count badges and Reset', () => {
    // Round 10: measured widths with two-digit days and counts, and a 20 px chevron on each menu: Select 160 +
    // From 184 + To 166 + Locations 159 + Vehicles 148 + Sources 146 + Reset 92 + six 8 px gaps = 1103.
    expect(MARGIN_INLINE_FILTERS_MIN_WIDTH).toBeGreaterThanOrEqual(1103);
    expect(marginFiltersFitInline(MARGIN_INLINE_FILTERS_MIN_WIDTH)).toBe(true);
    expect(marginFiltersFitInline(MARGIN_INLINE_FILTERS_MIN_WIDTH - 1)).toBe(false);
    // Page widths beside the sidebar: 1280 with it open is 976 (sheet); 1440 with it open is 1136 (bar).
    expect(marginFiltersFitInline(976)).toBe(false);
    expect(marginFiltersFitInline(1136)).toBe(true);
    expect(marginFiltersFitInline(0)).toBe(false);
  });

  it.each([632, 720, 888, 976])('a %i px row holds the Filters button, not the bar', (width) => {
    pageWidth(width);
    filters.preset = 'custom';
    filters.locationIds = ['loc-1'];
    renderOn('vehicles');
    const row = screen.getByTestId('margin-controls-row');
    expect(row.querySelector('button[aria-label^="Filters"]')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /^Locations/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Reset/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^From:/ })).toBeNull();
  });

  it.each([1136, 1280])('a %i px row holds the inline bar, with no scrollbar drawn', (width) => {
    pageWidth(width);
    filters.preset = 'custom';
    filters.locationIds = ['loc-1'];
    renderOn('vehicles');
    expect(screen.getByRole('button', { name: /^Locations/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^From:/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reset/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Filters/ })).toBeNull();
    const bar = screen.getByRole('button', { name: /^Locations/ }).parentElement as HTMLElement;
    expect(bar.className).toContain('scrollbar-hide');
    expect(bar.className).not.toContain('flex-wrap');
  });

  it('the Filters button names how many filters are in use, and the period sits beside it', () => {
    pageWidth(720);
    filters.preset = 'last_month';
    filters.locationIds = ['loc-1'];
    filters.vehicleIds = ['car-1', 'car-2'];
    renderOn('expenses');
    const trigger = screen.getByRole('button', { name: 'Filters, 4 active' });
    expect(trigger).toHaveTextContent('4');
    const row = screen.getByTestId('margin-controls-row');
    expect(row).toHaveTextContent('Dec 1 – 31, 2026');
  });

  it('with nothing chosen the button is plain "Filters"', () => {
    pageWidth(720);
    renderOn('vehicles');
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
  });
});

describe('the controls row keeps one height on all six tabs, whichever control it holds', () => {
  it.each([632, 976, 1136])('at %i px the row classes are identical on every tab', (width) => {
    pageWidth(width);
    filters.preset = 'custom';
    filters.sources = ['direct'];
    const classes = TABS.map((tab) => {
      const { unmount } = renderOn(tab);
      const cls = screen.getByTestId('margin-controls-row').className;
      unmount();
      return cls;
    });
    for (const cls of classes) expect(cls).toBe(classes[0]);
    expect(classes[0]).toContain('h-10');
    expect(classes[0]).toContain('md:h-11');
    expect(classes[0]).not.toMatch(/flex-wrap|min-h-/);
  });

  it.each(PERIOD_TABS)('%s at phone width: the row holds the Filters button', (tab) => {
    screenIs.mobile = true;
    pageWidth(343);
    renderOn(tab);
    expect(screen.getByRole('button', { name: /^Filters/ })).toBeInTheDocument();
  });
});
