/**
 * Council round 14 → 15, area H (Bookings, Customers).
 * - opus-A R14-1: Bookings and Customers loaded with half-strength bars that vanish on the grey page, and without
 *   their header buttons (and, on Bookings, the tab bar), so the page jumped when the data arrived. The real
 *   header and tab bar are drawn while loading, with the shared module skeleton in the body.
 * - opus-A R14-2: the Bookings calendar left its last week open after the last day.
 * - opus-A R14-3: the calendar was a role="grid" with no rows and plain weekday headers.
 * - fable-A R14-2: Customers in Cards view drew a 60 % edge straight on the grey page.
 */
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { getDaysInMonth, startOfMonth } from 'date-fns';

const state = vi.hoisted(() => ({
  loading: true,
  customers: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/hooks/useLocationFilteredFleet', () => ({
  useLocationFilteredFleet: () => ({
    bookings: [],
    vehicles: [],
    customers: state.customers,
    payments: [],
    createBooking: vi.fn(),
    createCustomer: vi.fn(),
    updateBookingStatus: vi.fn(),
    loading: state.loading,
    isAllLocations: true,
    currentLocation: null,
  }),
}));
vi.mock('@/contexts/FleetContext', () => ({ useFleet: () => ({ customers: state.customers, refreshCustomers: vi.fn() }) }));
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
vi.mock('@/hooks/useRealtimeTable', () => ({ useRealtimeTable: () => undefined }));
vi.mock('@/hooks/useGrowthCalculation', () => ({ useRevenueGrowth: () => ({ growth: null }) }));
vi.mock('@/hooks/useModuleNavigation', () => ({
  useModuleNavigation: () => ({
    goToBookingDetails: vi.fn(),
    goToVehicleDetails: vi.fn(),
    goToCustomerProfile: vi.fn(),
    goToPayments: vi.fn(),
  }),
}));
vi.mock('@/hooks/useMoney', () => ({ useMoney: () => ({ money: (n: unknown) => `$${Number(n ?? 0)}` }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
// Dialogs and the other tabs' bodies are not under test here.
vi.mock('@/components/dialogs/NewBookingDialog', () => ({ NewBookingDialog: () => null }));
vi.mock('@/components/dialogs/LogPastBookingDialog', () => ({ LogPastBookingDialog: () => null }));
vi.mock('@/components/dialogs/EnhancedBookingDialog', () => ({ EnhancedBookingDialog: () => null }));
vi.mock('@/components/dialogs/VehicleImageDialog', () => ({ VehicleImageDialog: () => null }));
vi.mock('@/components/dialogs/CustomerProfileDialog', () => ({ CustomerProfileDialog: () => null }));
vi.mock('@/components/dialogs/AddCustomerDialog', () => ({ AddCustomerDialog: () => null }));
vi.mock('@/components/import/ImportWizard', () => ({ ImportWizard: () => null }));
vi.mock('@/components/dashboard/PaymentTracker', () => ({ PaymentTracker: () => <p>Payments body</p> }));
vi.mock('@/components/dashboard/UpcomingBookingsCard', () => ({ UpcomingBookingsCard: () => null }));
vi.mock('@/components/dashboard/PreviousBookingsCard', () => ({ PreviousBookingsCard: () => null }));
vi.mock('@/components/common/AskRariQuickAction', () => ({ AskRariQuickAction: () => null }));

import { BookEnhanced } from '@/components/dashboard/BookEnhanced';
import { CRMSection } from '@/components/dashboard/CRMSection';
import { BookingCalendar } from '@/components/dashboard/BookingCalendar';
import { CUSTOMER_VIEW_STORAGE_KEY } from '@/lib/customerBookingDates';

const classes = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/);
/** No half-strength muted fill anywhere in the rendered page: it does not show on the grey canvas. */
const halfMuted = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('[class]')).filter((el) => classes(el).some((c) => /^bg-muted\/\d+$/.test(c)));

beforeEach(() => {
  localStorage.clear();
  state.loading = true;
  state.customers = [];
});

describe('Bookings while it loads (opus-A R14-1)', () => {
  const page = () =>
    render(
      <MemoryRouter initialEntries={['/dashboard/bookings']}>
        <BookEnhanced />
      </MemoryRouter>,
    );

  it('draws the real header with New booking and the tab bar, and the shared skeleton in the body', () => {
    const { container } = page();
    expect(screen.getByRole('heading', { level: 1, name: 'Bookings' })).toBeInTheDocument();
    expect(screen.getByTestId('new-booking-button')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More booking actions' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    for (const name of ['Overview', 'Calendar', 'Payments']) expect(screen.getByRole('tab', { name: new RegExp(name) })).toBeInTheDocument();
    // The summary row's skeleton in the overview's place, three figures as the loaded rail has.
    const skeleton = screen.getByTestId('tab-body-skeleton');
    expect(within(skeleton).getAllByTestId('skeleton-kpi-rail')).toHaveLength(1);
    expect(within(skeleton).getByTestId('skeleton-kpi-rail').children).toHaveLength(3);
    expect(halfMuted(container)).toEqual([]);
  });

  it('keeps the header and the tab bar in the same place once the data is there', () => {
    const view = page();
    const header = screen.getByRole('heading', { level: 1, name: 'Bookings' }).closest('header') as HTMLElement;
    const before = header.className;
    state.loading = false;
    view.rerender(
      <MemoryRouter initialEntries={['/dashboard/bookings']}>
        <BookEnhanced />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('tab-body-skeleton')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Bookings' }).closest('header')?.className).toBe(before);
    expect(screen.getAllByTestId('new-booking-button')).toHaveLength(1);
    expect(screen.getAllByRole('tablist')).toHaveLength(1);
  });
});

describe('Customers while it loads (opus-A R14-1)', () => {
  it('draws Export, Import and Add customer, and the shared skeleton with four figures, no half tints', () => {
    const { container } = render(
      <MemoryRouter>
        <CRMSection />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Customers' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export customers' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import customers' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add customer' })).toBeInTheDocument();
    const skeleton = screen.getByTestId('tab-body-skeleton');
    expect(within(skeleton).getByTestId('skeleton-kpi-rail').children).toHaveLength(4);
    expect(halfMuted(container)).toEqual([]);
    // No summary or list yet: no figures that read as real zeros.
    expect(screen.queryByRole('textbox', { name: /Search customers/ })).toBeNull();
  });
});

describe('Customers in Cards view draw the full edge on the grey page (fable-A R14-2)', () => {
  it('the card is white with the plain border, not a 60 % one', () => {
    state.loading = false;
    state.customers = [
      { id: 'c1', full_name: 'Test Renter', email: 'renter@example.test', phone: null, customer_status: 'active', lifetime_value: 0, total_bookings: 0, tags: [] },
    ];
    localStorage.setItem(CUSTOMER_VIEW_STORAGE_KEY, 'cards');
    render(
      <MemoryRouter>
        <CRMSection />
      </MemoryRouter>,
    );
    const name = screen.getByRole('button', { name: 'Open Test Renter profile' });
    const card = name.closest('.rounded-xl') as HTMLElement;
    expect(card).not.toBeNull();
    expect(classes(card)).toEqual(expect.arrayContaining(['border', 'bg-card']));
    expect(classes(card).some((c) => /^border-border\//.test(c))).toBe(false);
  });
});

describe('the Bookings calendar month grid (opus-A R14-2, R14-3)', () => {
  beforeEach(() => {
    state.loading = false;
  });

  const grid = () => screen.getByRole('grid', { name: 'Calendar grid' });

  it('is a grid of rows: one row of seven weekday column headers, then one row of seven cells per week', () => {
    render(<BookingCalendar />);
    const rows = within(grid()).getAllByRole('row');
    const [head, ...weeks] = rows;
    const headers = within(head).getAllByRole('columnheader');
    expect(headers).toHaveLength(7);
    expect(headers.map((h) => h.getAttribute('aria-label'))).toEqual([
      'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
    ]);
    for (const week of weeks) {
      expect(week.children).toHaveLength(7);
      for (const cell of Array.from(week.children)) expect(cell.getAttribute('role')).toBe('gridcell');
      // The rows add no box of their own: the cells stay on the grid's seven columns.
      expect(classes(week)).toContain('contents');
    }
    // Every cell of the grid sits in a row: nothing is a direct child of the grid but the rows.
    for (const child of Array.from(grid().children)) expect(child.getAttribute('role')).toBe('row');
  });

  it('closes the last week: empty cells after the last day, with the same edges, in every month of a year', () => {
    render(<BookingCalendar />);
    for (let m = 0; m < 12; m++) {
      const month = startOfMonth(new Date(new Date().getFullYear(), new Date().getMonth() + m));
      const lead = month.getDay();
      const days = getDaysInMonth(month);
      const trail = (7 - ((lead + days) % 7)) % 7;
      const weeks = within(grid()).getAllByRole('row').slice(1);
      expect(weeks).toHaveLength((lead + days + trail) / 7);
      const cells = weeks.flatMap((w) => Array.from(w.children));
      expect(cells.filter((c) => c.hasAttribute('data-calendar-day'))).toHaveLength(days);
      const tail = cells.slice(lead + days);
      expect(tail).toHaveLength(trail);
      for (const cell of tail) {
        expect(classes(cell)).toEqual(expect.arrayContaining(['border-r', 'border-b', 'border-border/40']));
        expect(cell.hasAttribute('data-calendar-day')).toBe(false);
      }
      fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    }
  });

  it('at 375 px the one-letter weekday headers are still named in full, and the last week is closed', () => {
    const width = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { value: 375, configurable: true });
    try {
      render(<BookingCalendar />);
      const [head, ...weeks] = within(grid()).getAllByRole('row');
      const headers = within(head).getAllByRole('columnheader');
      expect(headers.map((h) => h.textContent)).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S']);
      expect(headers[4]).toHaveAttribute('aria-label', 'Thursday');
      for (const week of weeks) expect(week.children).toHaveLength(7);
      const last = weeks[weeks.length - 1].lastElementChild as HTMLElement;
      expect(classes(last)).toEqual(expect.arrayContaining(['border-r', 'border-b']));
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
    }
  });

  it('keeps the arrow keys moving between days, across the week rows', () => {
    render(<BookingCalendar />);
    const days = () => Array.from(grid().querySelectorAll<HTMLElement>('[data-calendar-day]'));
    const first = days()[0];
    expect(first).toHaveAttribute('tabindex', '0');
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(days()[1]);
    fireEvent.keyDown(days()[1], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(days()[8]);
    fireEvent.keyDown(days()[8], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(days()[1]);
    fireEvent.keyDown(days()[1], { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(days()[0]);
  });
});
