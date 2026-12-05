/**
 * Council round 13 → 14, area H (Home, FleetCopilot).
 * - opus-A R13-2: the phone cut the amount on Home's top row ("458 balances outstanding · $2,238,…").
 * - opus-A R13-5: the Revenue card is a button with a focusable chart inside; the cards had no explicit name.
 * - opus-A R13-6: an empty "Next 4 hours" was a tall blank card at 1440.
 * - opus-B cross-group note: Home said "1 of 54 on rent" and "Free" where Pulse says "0 on rent · 1 late" and
 *   "Available".
 * - fable-A R13-2: the weekly digest cards drew a 60 % edge.
 * - opus-B R13-4: FleetCopilot's System alerts were dead text while the bell opens the same alerts.
 * - opus-A taste: three header comments described flat, unboxed, 2×2 layouts.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

const state = vi.hoisted(() => ({
  vehicles: [] as Array<Record<string, unknown>>,
  bookings: [] as Array<Record<string, unknown>>,
  notifications: [] as Array<Record<string, unknown>>,
  updates: [] as Array<{ table: string; values: unknown; id: unknown }>,
  brief: {} as Record<string, unknown>,
}));

vi.mock('@/integrations/supabase/client', () => {
  const from = (table: string) => {
    const query: Record<string, unknown> = {};
    for (const step of ['select', 'eq', 'order']) query[step] = () => query;
    query.limit = async () => ({ data: table === 'notifications' ? state.notifications : [], error: null });
    query.update = (values: unknown) => ({
      eq: async (_col: string, id: unknown) => {
        state.updates.push({ table, values, id });
        return { error: null };
      },
    });
    return query;
  };
  return { supabase: { from } };
});
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/useLocationFilteredFleet', () => ({
  useLocationFilteredFleet: () => ({ vehicles: state.vehicles, bookings: state.bookings, payments: [], loading: false }),
}));
vi.mock('@/hooks/useMoney', () => ({
  useMoney: () => ({ money: (n: number | string | null | undefined) => `$${Number(n ?? 0).toLocaleString('en-US')}` }),
}));
vi.mock('@/hooks/useChartData', () => ({
  useChartData: () => ({
    collectedData: [],
    revenueData: [
      { fullDate: '2026-11-20', revenue: 400, previousRevenue: 500 },
      { fullDate: '2026-11-21', revenue: 400, previousRevenue: 500 },
    ],
  }),
}));
vi.mock('@/components/charts/RevenueLineChart', () => ({ RevenueLineChart: () => <span data-testid="sparkline" /> }));
vi.mock('@/hooks/useDailyBrief', () => ({ useDailyBrief: () => state.brief }));
vi.mock('@/hooks/useModuleNavigation', () => ({
  useModuleNavigation: () => ({ goToPayments: vi.fn(), goToBookingDetails: vi.fn() }),
}));
vi.mock('@/components/dashboard/widgets/HeroKpiRail', () => ({ HeroKpiRail: () => null }));
vi.mock('@/components/dashboard/WeeklyDigestCard', () => ({ WeeklyDigestCard: () => null }));
vi.mock('@/components/common/AskRariQuickAction', () => ({ AskRariQuickAction: () => null }));
vi.mock('@/components/rari/RariVoiceInterface', () => ({ RariVoiceInterface: () => null }));

import { PulseStrip, NO_MOVES_COMING } from '@/components/dashboard/PulseStrip';
import { DailyBriefCard } from '@/components/dashboard/DailyBriefCard';
import { CoreEnhanced } from '@/components/dashboard/CoreEnhanced';

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');
const day = 24 * 60 * 60 * 1000;
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

let path = '';
const Probe = () => {
  const l = useLocation();
  path = `${l.pathname}${l.search}`;
  return null;
};

beforeEach(() => {
  state.vehicles = [];
  state.bookings = [];
  state.notifications = [];
  state.updates = [];
  path = '';
});

describe("Home's three cards", () => {
  const strip = () =>
    render(
      <MemoryRouter>
        <PulseStrip onModuleClick={() => undefined} />
      </MemoryRouter>,
    );

  it('word the fleet as Pulse does: a late car is "out", and the rest are "Available"', () => {
    state.vehicles = Array.from({ length: 54 }, (_, i) => ({ id: `v${i}`, status: 'available' }));
    // Checked out three days ago, due back yesterday: late, so out, and not "on rent".
    state.bookings = [{ id: 'b1', vehicle_id: 'v0', status: 'active', start_date: iso(-3 * day), end_date: iso(-day) }];
    strip();
    const fleet = screen.getByRole('button', { name: /^Fleet:/ });
    expect(within(fleet).getByText('1 of 54 out')).toBeInTheDocument();
    expect(within(fleet).getByText('Available')).toBeInTheDocument();
    expect(within(fleet).queryByText('Free')).toBeNull();
    expect(fleet.textContent).not.toMatch(/on rent/);
    expect(fleet).toHaveAttribute('aria-label', 'Fleet: 1 of 54 out, 53 available. Open Pulse');
  });

  it('name each card by its title, its figure and where it opens', () => {
    strip();
    expect(screen.getByRole('button', { name: /^Revenue: \$800 booked in the last 30 days, down 20% on the 30 days before, \$0 collected today\. Open Margin$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fleet: no vehicles yet. Open Pulse' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Next 4 hours: ${NO_MOVES_COMING.toLowerCase()}. Open Bookings` })).toBeInTheDocument();
  });

  it('an empty Next 4 hours says so in its body (round 15: once, with no caption repeating it)', () => {
    strip();
    const card = screen.getByRole('button', { name: /^Next 4 hours:/ });
    expect(within(card).queryByText('Nothing scheduled')).toBeNull();
    const body = within(card).getByText(NO_MOVES_COMING);
    expect(body.className.split(/\s+/)).toEqual(expect.arrayContaining(['text-sm', 'text-muted-foreground']));
  });

  it('with moves coming later, the card lists them and its name reads them out', () => {
    state.bookings = [
      { id: 'b2', status: 'confirmed', start_date: iso(2 * day), end_date: iso(4 * day), vehicle_name: 'Test Coupe' },
    ];
    strip();
    const card = screen.getByRole('button', { name: /^Next 4 hours: nothing scheduled\. Coming up: pickup Test Coupe at / });
    expect(within(card).getByText('Coming up')).toBeInTheDocument();
    expect(within(card).queryByText(NO_MOVES_COMING)).toBeNull();
  });

  it('the compact chart inside the Revenue card has no accessibility layer (no tab stop, no "application")', () => {
    const chart = read('components/charts/RevenueLineChart.tsx');
    const compact = chart.slice(chart.indexOf('if (compact) {'), chart.indexOf('</AreaChart>', chart.indexOf('if (compact) {')));
    expect(compact).toContain('<AreaChart accessibilityLayer={false}');
    expect(compact).toContain('aria-hidden="true"');
  });

  it("the cards' header comment describes cards, not flat sections", () => {
    const src = read('components/dashboard/PulseStrip.tsx');
    expect(src).not.toContain('three flat sections');
    expect(src).not.toContain('no bordered boxes');
  });
});

describe("the needs-you row keeps its money whole on a phone (opus-A R13-2)", () => {
  it('wraps the title below 640 px and keeps one line from 640 px', () => {
    state.brief = {
      loading: false,
      role: 'owner',
      isClear: false,
      greetingName: 'Sam',
      dateLabel: 'Dec 3, 2026',
      issues: [
        { id: 'outstanding-balance', severity: 'high', category: 'payment', title: '458 balances outstanding · $2,238,066', module: 'book' },
      ],
      out: 0,
      pickupsToday: 0,
      returnsToday: 0,
      collectedToday: 0,
      utilization: 0,
    };
    render(
      <MemoryRouter>
        <DailyBriefCard onModuleClick={() => undefined} />
      </MemoryRouter>,
    );
    const title = screen.getByText('458 balances outstanding · $2,238,066');
    const c = title.className.split(/\s+/);
    expect(c).toContain('sm:truncate');
    expect(c).toContain('break-words');
    expect(c).not.toContain('truncate');
    expect(c.some((x) => x.startsWith('line-clamp'))).toBe(false);
  });
});

describe('the weekly digest cards draw the full edge (fable-A R13-2)', () => {
  it('has no weakened edge on its cards', () => {
    const digest = read('components/dashboard/WeeklyDigestCard.tsx');
    expect(digest).not.toMatch(/<Card className="[^"]*border-border\//);
  });
});

describe('header comments match the layout (opus-A taste)', () => {
  it('Recent activity is a card; Jump to is rows in one card on the phone', () => {
    const activity = read('components/dashboard/widgets/LiveActivityStrip.tsx');
    expect(activity).not.toMatch(/\(no box/);
    const jump = read('components/dashboard/widgets/QuickJumpTiles.tsx');
    expect(jump).not.toContain('2×2');
    expect(jump).not.toContain('to the right of the LiveActivityStrip');
  });
});

describe("FleetCopilot's System alerts open where the bell's do (opus-B R13-4)", () => {
  const page = () =>
    render(
      <MemoryRouter initialEntries={['/dashboard/core']}>
        <CoreEnhanced />
        <Probe />
      </MemoryRouter>,
    );
  const openInsights = async () => {
    await waitFor(() => expect(screen.getAllByRole('tab').length).toBeGreaterThan(0));
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Insights/ }), { button: 0 });
    await screen.findByRole('heading', { name: 'System alerts' });
  };
  const alert = (id: string, type: string, message: string, data: Record<string, unknown> | null, read = false) => ({
    id,
    type,
    title: 'Title',
    message,
    read,
    data,
    created_at: new Date().toISOString(),
  });

  it('a routable alert is a button with a chevron that opens it and marks it read; others stay text', async () => {
    state.notifications = [
      alert('n1', 'deposit_due', 'Deposit due from a test renter', { booking_id: 'b1' }),
      alert('n2', 'team_member_joined', 'A test person joined the team', {}),
    ];
    page();
    await openInsights();
    expect(await screen.findByText('2 unread')).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: /A test person joined/ })).toBeNull();
    expect(screen.getByText('A test person joined the team')).toBeInTheDocument();

    const row = screen.getByRole('button', { name: /Deposit due from a test renter/ });
    expect(row.querySelector('svg.lucide-chevron-right')).not.toBeNull();
    fireEvent.click(row);

    expect(state.updates).toEqual([{ table: 'notifications', values: { read: true }, id: 'n1' }]);
    const url = new URL(path, 'http://x');
    expect(url.pathname).toBe('/dashboard/bookings');
    expect(url.searchParams.get('tab')).toBe('payments');
    expect(url.searchParams.get('paymentBookingId')).toBe('b1');
  });

  it('an alert already read opens without writing again', async () => {
    state.notifications = [alert('n1', 'late_return', 'Late return of a test car', { booking_id: 'b2' }, true)];
    page();
    await openInsights();
    fireEvent.click(await screen.findByRole('button', { name: /Late return of a test car/ }));
    expect(state.updates).toEqual([]);
    expect(path).toBe('/dashboard/bookings?bookingId=b2');
  });

  // Round 16 (owner, 2026-12-03): the two lists moved off the page onto one card each, with the card's soft
  // hairlines (src/lib/homeSurface.ts); src/test/council16C1Cards.test.tsx renders them.
  it('the two lists sit on cards with the card list, not on the page', () => {
    const core = read('components/dashboard/CoreEnhanced.tsx');
    expect(core).not.toContain('divide-border/60 border-y border-border/60');
    expect(core).not.toContain('<ul className="divide-y divide-border border-y border-border">');
    expect((core.match(/<ul className=\{SECTION_CARD_LIST\}>/g) ?? []).length).toBe(2);
    expect((core.match(/aria-labelledby="copilot-(insights|alerts)-heading"[\s\S]{0,80}SECTION_CARD\b/g) ?? []).length).toBe(2);
  });
});
