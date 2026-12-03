import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PartnersTab } from '@/components/margin/PartnersTab';
import { MarginFilterBar } from '@/components/margin/MarginFilterBar';
import { MarginMobileFilterSheet } from '@/components/margin/MarginMobileFilterSheet';
import { MARGIN_INLINE_FILTERS_MIN_WIDTH, marginFiltersFitInline } from '@/components/margin/marginFilterFit';

// Council round 9 → 10, area B. Partners (fable-B R9-2, R9-3, opus-B R9-1): below 2xl the contact and payout
// method are a muted second line under the name, so the name is readable at laptop widths and the card never
// scrolls sideways; from 2xl Name and Contact are columns that share the spare width. The Filters sheet
// (opus-B R9-2, R9-3, R9-4): menu buttons carry a chevron, the button says "Done", the date buttons are 40 px.

const screenIs = vi.hoisted(() => ({ desktop: true }));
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
  return { supabase: { from: (table: string) => chain(table) } };
});
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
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
  SOURCE_OPTIONS: [{ value: 'direct', label: 'Direct' }],
}));
const partners = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock('@/hooks/usePartners', () => ({
  usePartners: () => ({ partners: partners.rows, loading: false, deactivate: async () => undefined }),
}));
vi.mock('@/components/margin/PartnerDialog', () => ({ PartnerDialog: () => null }));
vi.mock('@/components/margin/PartnerStatementDrawer', () => ({ PartnerStatementDrawer: () => null }));

beforeEach(() => {
  screenIs.desktop = true;
  db.tables = {};
  partners.rows = [
    { id: 'partner-1', name: 'Example Partner (Private Owner)', email: 'example.owner@example.com', phone: null, payout_method: 'wire', is_active: true },
    { id: 'partner-2', name: 'Second Example Co', email: null, phone: null, payout_method: null, is_active: true },
  ];
  filters.preset = 'this_month';
  filters.locationIds = [];
});

describe('Margin → Partners: the name is readable at laptop widths, nothing is cut while the row has room', () => {
  it('below 2xl the contact and payout method are a second line under the name; their columns start at 2xl', async () => {
    render(<PartnersTab />);
    const open = await screen.findByRole('button', { name: 'Open statement for Example Partner (Private Owner)' });
    const nameCell = open.closest('td') as HTMLElement;
    for (const c of ['w-full', 'max-w-0', 'min-w-[10rem]', '2xl:w-[55%]']) expect(nameCell.className).toContain(c);
    expect(open.className).toContain('truncate');
    expect(open.getAttribute('title')).toBe('Example Partner (Private Owner)');

    const line = nameCell.querySelector('[data-inline-list]') as HTMLElement;
    expect(line).not.toBeNull();
    expect(line.className).toContain('2xl:hidden');
    expect(line).toHaveTextContent('example.owner@example.com');
    expect(line).toHaveTextContent('Wire');
    const contactInLine = within(line).getByText('example.owner@example.com');
    expect(contactInLine.className).toContain('truncate');
    expect(contactInLine.getAttribute('title')).toBe('example.owner@example.com');

    // The Contact and Payout method columns show only from 2xl.
    for (const name of ['Contact', 'Payout method']) {
      expect(screen.getByRole('columnheader', { name }).className).toMatch(/(^| )hidden( |$)/);
      expect(screen.getByRole('columnheader', { name }).className).toContain('2xl:table-cell');
    }
    const row = open.closest('tr') as HTMLElement;
    const contactCell = within(row).getAllByText('example.owner@example.com').map((el) => el.closest('td') as HTMLElement)
      .find((td) => td !== nameCell) as HTMLElement;
    for (const c of ['hidden', '2xl:table-cell', '2xl:w-[45%]', 'max-w-0', 'truncate']) expect(contactCell.className).toContain(c);
    expect(contactCell.className).not.toMatch(/max-w-\[\d+(\.\d+)?rem\]/);
    expect(contactCell.getAttribute('title')).toBe('example.owner@example.com');

    // A partner with no contact and no method has no empty second line.
    const second = screen.getByRole('button', { name: 'Open statement for Second Example Co' }).closest('td') as HTMLElement;
    expect(second.querySelector('[data-inline-list]')).toBeNull();

    // Edit and Deactivate stay in the pinned cell.
    const actions = within(row).getByRole('button', { name: /^Deactivate partner/ }).closest('td') as HTMLElement;
    expect(actions.className).toContain('sticky');
    expect(within(actions).getByRole('button', { name: /^Edit partner/ })).toBeInTheDocument();
  });

  it('at phone width the stacked rows are unchanged: no table, contact and method in the row', async () => {
    screenIs.desktop = false;
    render(<PartnersTab />);
    const open = await screen.findByRole('button', { name: 'Open statement for Example Partner (Private Owner)' });
    expect(screen.queryByRole('table')).toBeNull();
    const li = open.closest('li') as HTMLElement;
    expect(li).toHaveTextContent('example.owner@example.com');
    expect(li).toHaveTextContent('Wire');
  });
});

const chevronIn = (el: HTMLElement) => el.querySelector('svg.lucide-chevron-down');

describe('Margin filters: menus read as menus, the sheet says Done, dates are 40 px (opus-B R9-2, R9-3, R9-4)', () => {
  it('in the sheet (vertical) the three menus carry a chevron, and the From / To buttons are 40 px', () => {
    filters.preset = 'custom';
    filters.locationIds = ['loc-1'];
    render(<MarginFilterBar vertical />);
    for (const name of [/^Locations/, /^Vehicles/, /^Sources/]) {
      const button = screen.getByRole('button', { name });
      expect(chevronIn(button)).not.toBeNull();
      expect(button.className).toContain('h-10');
    }
    // The count badge stays beside the label, not pushed to the middle of a full-width button.
    const locations = screen.getByRole('button', { name: /^Locations/ });
    expect(locations.firstElementChild?.textContent).toBe('Locations1');
    for (const name of [/^From:/, /^To:/]) {
      const button = screen.getByRole('button', { name });
      expect(button.className).toContain('h-10');
      expect(button.className).not.toContain('h-9');
    }
  });

  it('in the inline bar the three menus carry the same chevron and stay 36 px (it only shows on desktop rows)', () => {
    filters.preset = 'custom';
    render(<MarginFilterBar />);
    for (const name of [/^Locations/, /^Vehicles/, /^Sources/]) {
      const button = screen.getByRole('button', { name });
      expect(chevronIn(button)).not.toBeNull();
      expect(button.className).toContain('h-9');
    }
    expect(screen.getByRole('button', { name: /^From:/ }).className).toContain('h-9');
  });

  it('the sheet closes with "Done": choices apply as they are made', async () => {
    screenIs.desktop = false;
    render(<MarginMobileFilterSheet />);
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }));
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
  });

  it('the inline threshold holds the widest bar with chevrons', () => {
    // Select 160 + From 184 + To 166 (two-digit days) + Locations 159, Vehicles 148, Sources 146 (each with a
    // two-digit count and a 20 px chevron) + Reset 92 + six 8 px gaps 48 = 1103.
    expect(MARGIN_INLINE_FILTERS_MIN_WIDTH).toBeGreaterThanOrEqual(1103);
    // The 1440 row beside the open sidebar measures 1121 px (states.json): the bar still shows there.
    expect(marginFiltersFitInline(1121)).toBe(true);
    expect(marginFiltersFitInline(976)).toBe(false);
    expect(marginFiltersFitInline(1102)).toBe(false);
  });
});
