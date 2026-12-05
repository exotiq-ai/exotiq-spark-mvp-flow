import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { EventImpactOverview } from '@/components/dashboard/EventImpactOverview';
import { MotorIQOverview } from '@/components/motoriq/MotorIQOverview';
import { RariTranscript } from '@/components/rari/RariTranscript';
import { AttentionRequiredTab } from '@/components/dashboard/pulse/AttentionRequiredTab';
import type { MotorIQState } from '@/hooks/useMotorIQ';
import type { ImpactEvent } from '@/lib/eventImpact';

// Council round 5, area B, rendered: the Demand forecast says its range once, uses the shared switch and
// real heading levels; MotorIQ "Your cars" names its columns once and says what it leaves out; an empty Rari
// transcript is one line with no lone Export; Pulse's unpaid requests open Vault on those requests.

const navigateSpy = vi.hoisted(() => vi.fn());
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigateSpy };
});
vi.mock('@/hooks/useMoney', () => ({
  useMoney: () => ({ money: (n: number | string | null | undefined) => `$${Number(n ?? 0).toLocaleString('en-US')}` }),
}));
vi.mock('@/components/motoriq/UtilizationRateChart', () => ({ UtilizationRateChart: () => null }));
vi.mock('@/components/rari/RariSearchDialog', () => ({ RariSearchDialog: () => null }));
vi.mock('@/components/rari/EmailSummaryButton', () => ({ EmailSummaryButton: () => null }));
const fleet = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('@/hooks/useLocationFilteredFleet', () => ({ useLocationFilteredFleet: () => fleet.current }));
vi.mock('@/hooks/useRealtimeTable', () => ({ useRealtimeTable: () => undefined }));
vi.mock('@/contexts/FleetContext', () => ({ useFleet: () => ({ refreshMaintenance: () => undefined }) }));
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
vi.mock('@/hooks/useFleetTasks', () => ({ useFleetTasks: () => ({ tasks: [] }) }));
vi.mock('@/hooks/useWorkOrders', () => ({ useWorkOrders: () => ({ overdueOrders: [], blockedOrders: [] }) }));

describe('Demand forecast (opus-B R4-5, R4-8; fable-B R4-6, R4-9)', () => {
  const days = Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-0${i + 2}`, demand: 50 }));
  const facts = { yoyChange: null, momChange: null, avgBookingDuration: '3 days' };
  const event: ImpactEvent = {
    id: 'e1',
    name: 'Art Week',
    date: '2026-12-02',
    endDate: '2026-12-05',
    category: 'festival',
    attendance: 76000,
    impactScore: 81,
    tier: 'major',
    evidence: 'curated',
    segmentImpact: { exotic: 1.36, sports: 1.37, luxury: 1.36, suv: 1.38 },
  };
  const renderForecast = (events: ImpactEvent[] = [event]) =>
    render(<EventImpactOverview events={events} segmentMultipliers={null} days={days} loading={false} facts={facts} />);

  it('says a shared range once: no four repeated figures under the headline', () => {
    const { container } = renderForecast();
    // Round 6: at the model's cap the figure is "up to +35%", never "+35–40%" (opus-B R5-1).
    expect(screen.getByText('Events can support up to +35% for every car group.')).toBeInTheDocument();
    expect(screen.queryAllByRole('term')).toHaveLength(0);
    // The range appears in the headline only (the event row says "up to +35%" for its own strongest class).
    expect(container.textContent?.match(/\+35% for/g)).toHaveLength(1);
    expect(container.textContent).not.toContain('35–40%');
  });

  it('"Confirmed only" is the shared switch with its label', () => {
    renderForecast();
    const toggle = screen.getByRole('switch', { name: 'Confirmed only' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  it('section headings are h2 under the page h1, with counts beside them, not inside', () => {
    const notable = { ...event, id: 'e2', name: 'Boat Show', tier: 'notable' as const };
    renderForecast([event, notable]);
    for (const name of ['Who is coming to town', 'Day by day', 'What is driving it']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    expect(screen.getByRole('heading', { level: 3, name: 'Notable events' })).toBeInTheDocument();
  });

  it('"What is driving it" is a flat list of rows, not a grid of bordered cards', () => {
    renderForecast();
    // "Art Week" is also the biggest draw in the summary; the list row is the one in the row-title face.
    const title = screen.getAllByText('Art Week').find((el) => el.className.includes('row-title')) as HTMLElement;
    expect(title.tagName).toBe('P');
    const row = title.closest('li') as HTMLElement;
    expect(row).not.toBeNull();
    expect(row.querySelector('.rounded-xl.border')).toBeNull();
    expect(within(row).getByText('76K expected')).toBeInTheDocument();
  });
});

describe('MotorIQ → Your cars (sonnet-B R4-4, opus-B R4-6, fable-B R4-4, R4-14)', () => {
  const car = (id: string, name: string, outOfService = false) => ({
    id,
    name,
    segment: 'exotic',
    outOfService,
    currentRate: 1200,
    forward7: { share: 0 },
    trailing30: { share: 0.4 },
  });
  const state = (action: 'hold' | 'raise') =>
    ({
      eventsReady: true,
      blockedUnavailable: false,
      snapshot: {
        asOf: '2026-12-02',
        timeZone: 'America/Phoenix',
        scope: 'all locations',
        summary: '3 cars across all locations (2 in maintenance are left out).',
        insights: [],
        outcomes: null,
        facts: {
          vehicles: [car('a', 'Audi R8'), car('b', 'BMW M4'), car('c', 'Ford GT'), car('m1', 'Lotus Emira', true), car('m2', 'Mini JCW', true)],
          fleet: {
            forward7: { share: 0, booked: 0, available: 21 },
            trailing30: { share: 0.4 },
            bookedRevenueNext30: { value: 0 },
            earnedLast30: { value: 1000 },
          },
        },
        recommendations: ['a', 'b', 'c'].map((id) => ({
          vehicleId: id,
          action: id === 'a' ? action : 'hold',
          confidence: 'high',
          changePct: id === 'a' && action === 'raise' ? 0.1 : 0,
          recommendedRate: 1320,
          eventRates: [],
        })),
      },
    }) as unknown as MotorIQState;
  const renderOverview = (action: 'hold' | 'raise') =>
    render(<MotorIQOverview state={state(action)} canApply onApplyRates={() => undefined} onOpenVehicle={() => undefined} onOpenTab={() => undefined} />);

  // Round 16 (owner, 2026-12-03): "Your cars" sits on one card, as Home's lists do (it sat in no box until then).
  it('names the columns once, counts what is priced against the fleet, and sits on one card', () => {
    renderOverview('hold');
    const section = screen.getByRole('region', { name: 'Your cars' });
    expect(section.className.split(/\s+/)).toEqual(expect.arrayContaining(['rounded-xl', 'border', 'bg-card']));
    expect(section.querySelector('.bg-card')).toBeNull();
    expect(within(section).getByRole('heading', { level: 2, name: 'Your cars' })).toBeInTheDocument();
    expect(within(section).getByText('3 of 5')).toBeInTheDocument();
    // One header row for lg; on each row the label is for small screens and screen readers only.
    const header = section.querySelector('[aria-hidden="true"].lg\\:grid') as HTMLElement;
    expect(header).toHaveTextContent('CarNext 7 daysLast 30 daysListed rateSuggestion');
    for (const label of within(section).getAllByText('Next 7 days').filter((el) => !header.contains(el))) {
      expect(label.className).toContain('lg:sr-only');
    }
  });

  it('shows the sort note only when a car needs a decision', () => {
    renderOverview('hold');
    expect(screen.queryByText(/needs a decision first/)).not.toBeInTheDocument();
    renderOverview('raise');
    expect(screen.getByText('Sorted: needs a decision first')).toBeInTheDocument();
  });

  it('opens the summary line in sentence case', () => {
    renderOverview('hold');
    expect(screen.getByText(/^All locations · as of Dec 2, 2026/)).toBeInTheDocument();
  });
});

describe('Rari transcript, empty (fable-B R4-12)', () => {
  it('is a heading and one line: no tall empty card and no lone disabled Export', () => {
    const { container } = render(<RariTranscript messages={[]} isConnected={false} conversationId="conversation-1" />);
    expect(screen.getByRole('heading', { name: 'Conversation transcript' })).toBeInTheDocument();
    expect(screen.getByText('Start a conversation to see the live transcript here.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export the transcript' })).not.toBeInTheDocument();
    expect(container.innerHTML).not.toContain('min-h-[500px]');
  });
});

describe('Pulse → Unpaid payment requests (opus-B M2, M8; fable-B M17)', () => {
  it('opens Vault payments filtered to those requests, and the label wraps instead of being cut', () => {
    navigateSpy.mockClear();
    fleet.current = {
      vehicles: [],
      bookings: [],
      maintenance: [],
      customers: [],
      documents: [],
      payments: Array.from({ length: 7 }, (_, i) => ({
        id: `p${i}`,
        booking_id: null,
        amount: 100,
        payment_status: 'pending',
        payment_type: 'rental',
      })),
    };
    render(
      <MemoryRouter>
        <AttentionRequiredTab />
      </MemoryRouter>,
    );
    const row = screen.getByRole('button', { name: /^Unpaid payment requests/ });
    expect(within(row).getByText('Unpaid payment requests').className).not.toContain('truncate');
    fireEvent.click(row);
    fireEvent.click(screen.getByRole('button', { name: /more not listed here/ }));
    expect(navigateSpy).toHaveBeenCalledWith('/dashboard/vault?view=payments&filter=requests');
  });
});
