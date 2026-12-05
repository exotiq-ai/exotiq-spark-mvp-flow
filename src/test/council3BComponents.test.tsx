import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AttentionRequiredTab } from '@/components/dashboard/pulse/AttentionRequiredTab';
import { VehiclesOutNow } from '@/components/dashboard/pulse/VehiclesOutNow';
import { FleetStatusRows } from '@/components/dashboard/pulse/FleetStatusRows';
import { ComplianceStackedBar } from '@/components/charts/ComplianceStackedBar';
import { MarginCharts } from '@/components/margin/MarginPeriodSummary';
import { MarginOverview } from '@/components/margin/MarginOverview';
import { marginSummary } from '@/lib/marginSummary';

// Council round 2, area B, rendered: Pulse no longer calls a booking that never started a late return;
// Margin's empty period collapses even when it holds cancelled bookings; the Margin summary has no boxed,
// selected-looking tile and its formulas open on tap; Vault shows each compliance category once.

const HOUR = 60 * 60 * 1000;
const iso = (hoursFromNow: number) => new Date(Date.now() + hoursFromNow * HOUR).toISOString();

const fleet = vi.hoisted(() => ({
  current: {} as Record<string, unknown[]>,
}));
vi.mock('@/hooks/useLocationFilteredFleet', () => ({ useLocationFilteredFleet: () => fleet.current }));
vi.mock('@/hooks/useRealtimeTable', () => ({ useRealtimeTable: () => undefined }));
vi.mock('@/contexts/FleetContext', () => ({ useFleet: () => ({ refreshMaintenance: () => undefined }) }));
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
vi.mock('@/hooks/useFleetTasks', () => ({ useFleetTasks: () => ({ tasks: [] }) }));
vi.mock('@/hooks/useWorkOrders', () => ({ useWorkOrders: () => ({ overdueOrders: [], blockedOrders: [] }) }));

const margin = vi.hoisted(() => ({
  current: { loading: false, bookings: [], payments: [], expenses: [], payouts: [], pendingPayouts: [] } as Record<string, unknown>,
}));
vi.mock('@/components/margin/useMarginData', async () => {
  const rules = await vi.importActual<typeof import('@/lib/marginSummary')>('@/lib/marginSummary');
  return { ...rules, useMarginData: () => margin.current };
});
// The five chart cards are not under test: each is a marker, so a test can tell whether they were drawn.
vi.mock('@/components/margin/RevenueExpenseTrendChart', () => ({ RevenueExpenseTrendChart: () => <div>chart:trend</div> }));
vi.mock('@/components/margin/ExpenseBreakdownChart', () => ({ ExpenseBreakdownChart: () => <div>chart:breakdown</div> }));
vi.mock('@/components/margin/RevenueBySourceCard', () => ({ RevenueBySourceCard: () => <div>chart:source</div> }));
vi.mock('@/components/margin/TopBottomMarginVehicles', () => ({ TopBottomMarginVehicles: () => <div>chart:vehicles</div> }));
vi.mock('@/components/margin/TenantOverheadCard', () => ({ TenantOverheadCard: () => <div>chart:overhead</div> }));

const vehicles = [
  { id: 'v1', make: 'Audi', model: 'S8', status: 'available' },
  { id: 'v2', make: 'Audi', model: 'R8', status: 'available' },
  { id: 'v3', make: 'BMW', model: 'M4', status: 'maintenance' },
];
const booking = (id: string, vehicle_id: string, status: string, start: number, end: number) => ({
  id,
  vehicle_id,
  status,
  start_date: iso(start),
  end_date: iso(end),
  customer_name: `Renter ${id}`,
});
const emptyFleet = { vehicles, bookings: [], payments: [], maintenance: [], customers: [], documents: [] };

describe('Pulse: a late return is a car that went out', () => {
  beforeEach(() => localStorage.clear());

  it('files confirmed bookings that were never checked out under "Never picked up", not "Late returns"', () => {
    fleet.current = {
      ...emptyFleet,
      bookings: [
        booking('stale-1', 'v1', 'confirmed', -24 * 40, -24 * 37),
        booking('stale-2', 'v2', 'confirmed', -24 * 20, -24 * 18),
        booking('late-1', 'v1', 'active', -72, -5),
      ],
    };
    render(
      <MemoryRouter>
        <AttentionRequiredTab />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: '3 items need attention' })).toBeInTheDocument();
    const late = screen.getByRole('button', { name: /^Late returns/ });
    expect(late).toHaveTextContent('1');
    // Round 4: the label is short enough for a phone; what to do opens with the row.
    const never = screen.getByRole('button', { name: /^Never picked up/ });
    expect(never).toHaveTextContent('2');

    fireEvent.click(never);
    expect(screen.getAllByText(/no check-out recorded/)).toHaveLength(2);
    expect(screen.getByText(/Close or cancel these bookings/)).toBeInTheDocument();
  });

  it('Happening Now lists only the checked-out car as late, and says where its link goes', () => {
    fleet.current = {
      ...emptyFleet,
      bookings: [
        ...Array.from({ length: 12 }, (_, i) => booking(`late-${i}`, 'v1', 'active', -200, -30 - i)),
        booking('stale-1', 'v2', 'confirmed', -24 * 40, -24 * 37),
      ],
    };
    render(
      <MemoryRouter>
        <VehiclesOutNow />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole('button', { name: /Late: .* late\. View booking/ })).toHaveLength(8);
    expect(screen.queryByRole('button', { name: /Renter stale-1/ })).not.toBeInTheDocument();
    // The link names its destination; it does not promise a filtered list Bookings does not have.
    expect(screen.getByRole('button', { name: /4 more late not listed here\. Open Bookings/ })).toBeInTheDocument();
    expect(screen.queryByText(/more late in Bookings/)).not.toBeInTheDocument();
  });

  it('shows fleet status as flat rows with the same figures and destinations', () => {
    fleet.current = { ...emptyFleet, bookings: [booking('out-1', 'v1', 'active', -5, 30)] };
    render(
      <MemoryRouter>
        <FleetStatusRows />
      </MemoryRouter>,
    );
    expect(screen.getByText(/vehicles in the fleet/)).toHaveTextContent('3 vehicles in the fleet');
    expect(screen.getByRole('button', { name: '1 Available. Open Fleet' })).toHaveTextContent('33%');
    expect(screen.getByRole('button', { name: '1 On rent. Open Bookings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 Maintenance. Open Fleet maintenance' })).toBeInTheDocument();
  });
});

describe('Margin: the period charts', () => {
  const cancelled = (total: number) => ({ id: `b-${total}`, vehicle_id: 'v1', total_value: total, status: 'cancelled' });

  it('draw nothing when every booking in the period is cancelled (the table above says it is empty)', () => {
    margin.current = { ...margin.current, bookings: [cancelled(1200), cancelled(800)], expenses: [] };
    const { container } = render(<MarginCharts />);
    expect(screen.queryByText(/^chart:/)).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });

  it('are drawn when a booking counts for revenue, or when there are expenses', () => {
    margin.current = {
      ...margin.current,
      bookings: [cancelled(1200), { id: 'b-ok', vehicle_id: 'v1', total_value: 900, status: 'completed' }],
      expenses: [],
    };
    const first = render(<MarginCharts />);
    expect(screen.getAllByText(/^chart:/)).toHaveLength(5);
    first.unmount();

    margin.current = { ...margin.current, bookings: [cancelled(1200)], expenses: [{ id: 'e1', vehicle_id: 'v1', amount: 50 }] };
    render(<MarginCharts />);
    expect(screen.getAllByText(/^chart:/)).toHaveLength(5);
  });

  it('stay out of the way while the period is loading', () => {
    margin.current = { ...margin.current, loading: true, bookings: [], expenses: [] };
    render(<MarginCharts />);
    expect(screen.queryByText(/nothing to chart/)).not.toBeInTheDocument();
    margin.current = { ...margin.current, loading: false };
  });
});

describe('Margin summary', () => {
  const summary = marginSummary({
    bookings: [{ total_value: 1000, platform_fee_amount: 100, status: 'confirmed' }],
    payments: [],
    expenses: [{ vehicle_id: 'v1', amount: 200 }],
    payouts: [],
    pendingPayouts: [],
  });

  it('draws no boxed tile and no tinted border; the other figures are the shared rails', () => {
    const { container } = render(<MarginOverview loading={false} summary={summary} />);
    expect(container.querySelector('[class*="border-primary"]')).toBeNull();
    expect(container.querySelector('.rounded-xl, .rounded-lg')).toBeNull();
    expect(within(screen.getByLabelText('Margin and gross booked')).getAllByRole('term').map((t) => t.textContent)).toEqual([
      'Margin',
      'Gross booked',
    ]);
    expect(within(screen.getByLabelText('What the net is made of')).getAllByRole('term')).toHaveLength(6);
  });

  it('keeps the health pill on one line', () => {
    render(<MarginOverview loading={false} summary={summary} />);
    expect(screen.getByText('Healthy').className).toContain('whitespace-nowrap');
  });

  it('opens each formula on a click or tap, from a 40 px target', () => {
    render(<MarginOverview loading={false} summary={summary} />);
    const net = screen.getByRole('button', { name: 'How Operator net is calculated' });
    const pct = screen.getByRole('button', { name: 'How Margin is calculated' });
    for (const trigger of [net, pct]) expect(trigger.className).toMatch(/\bh-10\b.*\bw-10\b/);

    expect(screen.queryByText(/Gross booked − platform fees/)).not.toBeInTheDocument();
    fireEvent.click(net);
    expect(screen.getByText(/Gross booked − platform fees/)).toBeInTheDocument();
    fireEvent.click(pct);
    expect(screen.getByText('Operator net ÷ gross booked.')).toBeInTheDocument();
  });
});

describe('Vault: compliance is shown once', () => {
  it('one row per category, each with its score, its bar and what needs doing', () => {
    fleet.current = {
      ...emptyFleet,
      documents: [
        { id: 'd1', type: 'insurance', expires_at: iso(-24 * 40) },
        { id: 'd2', type: 'insurance', expires_at: iso(24 * 300) },
        { id: 'd3', type: 'registration', expires_at: iso(24 * 10) },
      ],
    };
    render(<ComplianceStackedBar />);
    const block = screen.getByRole('region', { name: 'Compliance overview' });
    const rows = within(within(block).getByRole('list', { name: 'Compliance by category' })).getAllByRole('listitem');
    expect(rows.length).toBeGreaterThanOrEqual(2);

    const insurance = within(block).getByTestId('compliance-insurance');
    expect(insurance).toHaveTextContent('50%');
    expect(insurance).toHaveTextContent('1 of 2');
    expect(within(insurance).getByText('1 expired')).toBeInTheDocument();
    expect(within(insurance).getByRole('img')).toHaveAccessibleName(/Insurance: 1 compliant, 0 expiring within 30 days, 1 expired/);
    // Each category name is printed once: no second set of percentage tiles under a chart.
    expect(within(block).getAllByText('Insurance')).toHaveLength(1);
    // The legend is plain muted words; only the swatch is coloured.
    const legend = within(block).getByRole('list', { name: 'Legend' });
    expect(legend.className).toContain('text-muted-foreground');
    expect(legend.className).toContain('text-xs');
  });
});
