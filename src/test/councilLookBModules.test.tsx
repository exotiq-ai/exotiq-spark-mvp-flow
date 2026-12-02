import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ModuleHeader, MODULE_TITLE_CLASS } from '@/components/dashboard/ModuleHeader';
import { PulseEnhanced } from '@/components/dashboard/PulseEnhanced';
import { CoreEnhanced } from '@/components/dashboard/CoreEnhanced';
import { TodaySnapshot } from '@/components/dashboard/pulse/TodaySnapshot';
import { MarginOverview } from '@/components/margin/MarginOverview';
import { MarginHeroOverview } from '@/components/margin/MarginHeroOverview';
import { marginSummary } from '@/lib/marginSummary';

// Look pass, area B: one page header for every module, one summary pattern (the KPI rail) in place of rows of
// boxed stat cards, and a Stripe balance that is never a number when Stripe did not answer.

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => {
  const rows = { data: [], error: null };
  const query: Record<string, unknown> = {};
  for (const step of ['select', 'eq', 'order']) query[step] = () => query;
  query.limit = async () => rows;
  return {
    supabase: {
      from: () => query,
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
      functions: { invoke: (...args: unknown[]) => invoke(...args) },
    },
  };
});
vi.mock('@/contexts/TeamContext', () => ({
  useTeam: () => ({
    currentTeam: { id: 'team-1', is_demo_account: false },
    selectedLocationId: 'all',
    currentLocation: null,
    locations: [],
  }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/useLocationFilteredFleet', () => ({
  useLocationFilteredFleet: () => ({ vehicles: [], bookings: [], payments: [], documents: [], loading: false }),
}));
vi.mock('@/hooks/useMoney', () => ({
  useMoney: () => ({ money: (n: number | string | null | undefined) => `$${Number(n ?? 0).toLocaleString('en-US')}` }),
}));
vi.mock('@/hooks/useModuleNavigation', () => ({
  useModuleNavigation: () => ({ goToPayments: vi.fn(), goToBookingDetails: vi.fn() }),
}));
vi.mock('@/components/dialogs/PaymentExportDialog', () => ({ PaymentExportDialog: () => null }));
vi.mock('@/components/dashboard/pulse/HappeningNow', () => ({ HappeningNow: () => <div>body:now</div> }));
vi.mock('@/components/dashboard/pulse/AttentionRequiredTab', () => ({ AttentionRequiredTab: () => null }));
vi.mock('@/components/dashboard/pulse/TelematicsTab', () => ({ TelematicsTab: () => null }));
vi.mock('@/components/dashboard/pulse/FleetMapTab', () => ({ FleetMapTab: () => null }));
vi.mock('@/components/common/AskRariQuickAction', () => ({ AskRariQuickAction: () => null }));
vi.mock('@/components/rari/RariVoiceInterface', () => ({ RariVoiceInterface: () => <div>body:rari</div> }));
vi.mock('@/components/dialogs/AddVehicleDialog', () => ({ AddVehicleDialog: () => null }));
vi.mock('@/components/dialogs/NewBookingDialog', () => ({ NewBookingDialog: () => null }));
vi.mock('@/components/dialogs/ScheduleMaintenanceDialog', () => ({ ScheduleMaintenanceDialog: () => null }));
vi.mock('@/components/dialogs/SendMessageDialog', () => ({ SendMessageDialog: () => null }));
vi.mock('@/components/dialogs/GenerateReportDialog', () => ({ GenerateReportDialog: () => null }));
vi.mock('@/components/dialogs/PriceOptimizationDialog', () => ({ PriceOptimizationDialog: () => null }));

describe('module page header', () => {
  it('is one visible h1 with the module name, an optional description and controls beside it', () => {
    render(
      <ModuleHeader title="Margin" description="Where the money went this period.">
        <button type="button">This month</button>
      </ModuleHeader>,
    );
    const title = screen.getByRole('heading', { level: 1, name: 'Margin' });
    expect(title.className).toBe(MODULE_TITLE_CLASS);
    expect(title.className).not.toContain('sr-only');
    expect(screen.getByText('Where the money went this period.')).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'This month' })).toBeInTheDocument();
  });

  it('Pulse and FleetCopilot each open with their sidebar name as the only h1, in the same style', async () => {
    const pulse = render(
      <MemoryRouter>
        <PulseEnhanced />
      </MemoryRouter>,
    );
    const pulseTitles = screen.getAllByRole('heading', { level: 1 });
    expect(pulseTitles.map((h) => h.textContent)).toEqual(['Pulse']);
    expect(pulseTitles[0].className).toBe(MODULE_TITLE_CLASS);
    pulse.unmount();

    render(
      <MemoryRouter>
        <CoreEnhanced />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getAllByRole('tab').length).toBeGreaterThan(0));
    const copilotTitles = screen.getAllByRole('heading', { level: 1 });
    expect(copilotTitles.map((h) => h.textContent)).toEqual(['FleetCopilot™']);
    expect(copilotTitles[0].className).toBe(MODULE_TITLE_CLASS);
  });
});

describe('module summaries are one KPI rail, not a row of stat cards', () => {
  it("Pulse's snapshot is a described list of four figures; only the ones that lead somewhere are buttons", () => {
    render(
      <MemoryRouter>
        <TodaySnapshot />
      </MemoryRouter>,
    );
    const rail = screen.getByLabelText('Today');
    expect(rail.tagName).toBe('DL');
    expect(within(rail).getAllByRole('term').map((t) => t.textContent)).toEqual([
      'Vehicles out',
      'Pickups today',
      'Returns today',
      'Collected today',
    ]);
    expect(within(rail).getAllByRole('button')).toHaveLength(3);
    expect(within(screen.getByTestId('kpi-vehicles-out')).queryByRole('button')).toBeNull();
  });
});

describe('Vault → Payments balances', () => {
  beforeEach(() => invoke.mockReset());

  const summary = { total_collected: 1322408, balance_due: 900, balance_due_count: 2, outstanding: [] };
  const mockBalance = (balance: Record<string, unknown>) =>
    invoke.mockImplementation(async (name: string) =>
      name === 'stripe-payment-history'
        ? { data: { stripe_payments: [], local_payments: [], local_total: 0 }, error: null }
        : { data: { balance, payouts: [], summary }, error: null },
    );
  const renderPayments = async () => {
    const { PaymentsSection } = await import('@/components/dashboard/PaymentsSection');
    render(<PaymentsSection />);
  };

  it('shows no digit at all in either balance when Stripe did not answer, and says why once with a retry', async () => {
    mockBalance({ available: 1124047, pending: 132241, currency: 'USD', using_fallback: true });
    await renderPayments();
    await waitFor(() => expect(screen.getByLabelText('Payment totals')).toBeInTheDocument());

    for (const key of ['kpi-available', 'kpi-pending']) {
      const cell = screen.getByTestId(key);
      expect(cell.textContent).not.toMatch(/\d/);
      expect(within(cell).getByText('Unavailable')).toBeInTheDocument();
      expect(within(cell).getByText('Stripe balance unavailable')).toBeInTheDocument();
    }
    // The totals that come from the team's own records are still shown.
    expect(within(screen.getByTestId('kpi-collected')).getByText('$1,322,408')).toBeInTheDocument();
    expect(screen.getByText(/Stripe did not answer/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Retry' })).toHaveLength(1);
  });

  it('shows four figures in one rail when Stripe answered; the amount owed opens its list', async () => {
    mockBalance({ available: 500, pending: 40, currency: 'USD', unavailable: false, connected_account: true });
    await renderPayments();
    await waitFor(() => expect(screen.getByText('$500')).toBeInTheDocument());
    const rail = screen.getByLabelText('Payment totals');
    expect(within(rail).getAllByRole('term').map((t) => t.textContent)).toEqual([
      'Available balance',
      'Pending balance',
      'Total collected',
      'Balance due',
    ]);
    expect(within(rail).getAllByRole('button')).toHaveLength(1);
    expect(within(screen.getByTestId('kpi-balance-due')).getByRole('button')).toHaveTextContent('$900');
    expect(screen.queryByText(/Stripe did not answer/)).toBeNull();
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

  it('is the same on a phone as on a desktop: one layout, the same labels and figures', () => {
    const desktop = render(<MarginOverview loading={false} summary={summary} />);
    const desktopText = desktop.container.textContent;
    desktop.unmount();
    const phone = render(<MarginHeroOverview loading={false} summary={summary} />);
    expect(phone.container.textContent).toBe(desktopText);
    expect(screen.getByText('Operator net')).toBeInTheDocument();
    expect(within(screen.getByLabelText('What the net is made of')).getAllByRole('term')).toHaveLength(6);
  });

  it('sets every figure in tabular numerals', () => {
    const { container } = render(<MarginOverview loading={false} summary={summary} />);
    const figures = Array.from(container.querySelectorAll('dd, .text-3xl, .text-xl')).filter((el) => /\d/.test(el.textContent ?? ''));
    expect(figures.length).toBeGreaterThan(6);
    for (const figure of figures) expect(figure.className).toContain('tabular-nums');
  });
});
