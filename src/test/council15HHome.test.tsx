/**
 * Council round 14 → 15, area H (Home).
 * - opus-A R14-4: in the dark theme the Today / This week switch showed no selected fill (the selected option and
 *   the track were the same 12 % tone). Track `bg-muted`, selected `bg-background`: Fleet's view switch.
 * - opus-A taste: an empty Next 4 hours said "nothing" twice (caption and body). The body says it once.
 * - opus-A taste: the Fleet and Next 4 hours cards put a list inside a button (invalid HTML). Spans now.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  vehicles: [] as Array<Record<string, unknown>>,
  bookings: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/useLocationFilteredFleet', () => ({
  useLocationFilteredFleet: () => ({ vehicles: state.vehicles, bookings: state.bookings, payments: [], loading: false }),
}));
vi.mock('@/hooks/useMoney', () => ({ useMoney: () => ({ money: (n: unknown) => `$${Number(n ?? 0)}` }) }));
vi.mock('@/hooks/useChartData', () => ({ useChartData: () => ({ collectedData: [], revenueData: [] }) }));
vi.mock('@/components/charts/RevenueLineChart', () => ({ RevenueLineChart: () => <span data-testid="sparkline" /> }));
vi.mock('@/hooks/useDailyBrief', () => ({
  useDailyBrief: () => ({
    loading: false,
    role: 'owner',
    isClear: true,
    greetingName: 'Sam',
    dateLabel: 'Dec 3, 2026',
    issues: [],
    out: 0,
    pickupsToday: 0,
    returnsToday: 0,
    collectedToday: 0,
    utilization: 0,
  }),
}));
vi.mock('@/hooks/useModuleNavigation', () => ({ useModuleNavigation: () => ({}) }));
vi.mock('@/components/dashboard/widgets/HeroKpiRail', () => ({ HeroKpiRail: () => null }));
vi.mock('@/components/dashboard/WeeklyDigestCard', () => ({ WeeklyDigestCard: () => null }));

import { PulseStrip, NEXT_HOURS_EMPTY, NO_MOVES_COMING } from '@/components/dashboard/PulseStrip';
import { DailyBriefCard } from '@/components/dashboard/DailyBriefCard';

const classes = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/);
const hour = 60 * 60 * 1000;
const day = 24 * hour;
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

beforeEach(() => {
  state.vehicles = [];
  state.bookings = [];
});

describe("Home's Today / This week switch shows which is on in both themes (opus-A R14-4)", () => {
  const brief = () =>
    render(
      <MemoryRouter>
        <DailyBriefCard onModuleClick={() => undefined} />
      </MemoryRouter>,
    );

  it('is a full muted track with the selected option on the page colour, as Fleet\'s view switch', () => {
    brief();
    const track = screen.getByRole('tablist', { name: 'Brief timeframe' });
    expect(classes(track)).toContain('bg-muted');
    expect(classes(track).some((c) => /^bg-muted\//.test(c))).toBe(false);

    const today = screen.getByRole('tab', { name: 'Today' });
    const week = screen.getByRole('tab', { name: 'This week' });
    expect(today).toHaveAttribute('aria-selected', 'true');
    expect(classes(today)).toContain('bg-background');
    expect(classes(today)).not.toContain('bg-card');
    expect(classes(week)).not.toContain('bg-background');

    fireEvent.click(week);
    const weekNow = screen.getByRole('tab', { name: 'This week' });
    expect(weekNow).toHaveAttribute('aria-selected', 'true');
    expect(classes(weekNow)).toContain('bg-background');
    expect(classes(screen.getByRole('tab', { name: 'Today' }))).not.toContain('bg-background');
  });

  it('the selected fill and the track are apart in the light and in the dark theme', () => {
    const css = readFileSync(resolve(__dirname, '..', 'index.css'), 'utf8');
    const block = (selector: string) => {
      const start = css.indexOf(`${selector} {`);
      return css.slice(start, css.indexOf('\n  }', start));
    };
    const lightness = (scope: string, token: string) => {
      const m = block(scope).match(new RegExp(`--${token}:\\s*[\\d.]+ [\\d.]+% ([\\d.]+)%`));
      if (!m) throw new Error(`--${token} not found in ${scope}`);
      return Number(m[1]);
    };
    for (const scope of [':root', '.dark']) {
      // Selected option (background) against the track (muted): at least 7 points of lightness apart.
      expect(Math.abs(lightness(scope, 'background') - lightness(scope, 'muted'))).toBeGreaterThanOrEqual(7);
      // The track against the page it sits on.
      expect(Math.abs(lightness(scope, 'muted') - lightness(scope, 'page'))).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('Next 4 hours says "nothing" once (opus-A taste)', () => {
  const strip = () =>
    render(
      <MemoryRouter>
        <PulseStrip onModuleClick={() => undefined} />
      </MemoryRouter>,
    );

  it('with nothing now or later: the body line only, no caption repeating it', () => {
    strip();
    const card = screen.getByRole('button', { name: /^Next 4 hours:/ });
    expect(within(card).getByText(NO_MOVES_COMING)).toBeInTheDocument();
    expect(within(card).queryByText(NEXT_HOURS_EMPTY)).toBeNull();
    expect(card).toHaveAttribute('aria-label', `Next 4 hours: ${NO_MOVES_COMING.toLowerCase()}. Open Bookings`);
  });

  it('with moves later: the caption says the window is empty and the body lists what comes next', () => {
    state.bookings = [{ id: 'b1', status: 'confirmed', start_date: iso(2 * day), end_date: iso(4 * day), vehicle_name: 'Test Coupe' }];
    strip();
    const card = screen.getByRole('button', { name: /^Next 4 hours:/ });
    expect(within(card).getByText(NEXT_HOURS_EMPTY)).toBeInTheDocument();
    expect(within(card).getByText('Coming up')).toBeInTheDocument();
    expect(within(card).queryByText(NO_MOVES_COMING)).toBeNull();
  });
});

describe('the Fleet and Next 4 hours cards hold only phrasing content (opus-A taste)', () => {
  it('no list or block element inside the card buttons; the rows still stack', () => {
    state.vehicles = [
      { id: 'v1', status: 'available' },
      { id: 'v2', status: 'maintenance' },
    ];
    state.bookings = [
      { id: 'b1', status: 'confirmed', start_date: iso(hour), end_date: iso(2 * day), vehicle_name: 'Test Coupe' },
      { id: 'b2', status: 'confirmed', start_date: iso(2 * hour), end_date: iso(3 * day), vehicle_name: 'Test Roadster' },
    ];
    render(
      <MemoryRouter>
        <PulseStrip onModuleClick={() => undefined} />
      </MemoryRouter>,
    );
    for (const name of [/^Fleet:/, /^Next 4 hours:/]) {
      const card = screen.getByRole('button', { name });
      expect(card.querySelectorAll('ul, ol, li, div, p')).toHaveLength(0);
    }
    // The moves are still one per line: each row is a block-level flex span.
    const next = screen.getByRole('button', { name: /^Next 4 hours:/ });
    const row = within(next).getByText('Test Coupe').parentElement as HTMLElement;
    expect(row.tagName).toBe('SPAN');
    expect(classes(row)).toContain('flex');
    // The fleet counts too, under the bar.
    const fleet = screen.getByRole('button', { name: /^Fleet:/ });
    const available = within(fleet).getByText('Available').parentElement as HTMLElement;
    expect(available.tagName).toBe('SPAN');
    expect(classes(available)).toContain('flex');
  });
});
