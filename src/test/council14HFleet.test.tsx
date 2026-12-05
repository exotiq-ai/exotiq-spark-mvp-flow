/**
 * Council round 13 → 14, area H (Fleet).
 * - sonnet-A / fable-A / opus-A R13-1 (P2): Fleet's ⋯ menu was drawn only below 768 px, so at a desk a hidden
 *   booking-site summary could not come back and "View booking site" had no home. The menu is drawn at every
 *   width while the site is live; Import and Refresh stay phone-only inside it (they are buttons from 768 px).
 * - fable-A / opus-A taste: the hidden summary's threshold never dropped. It now follows the live count down.
 * - opus-A taste: the folded task heading named a list that is not rendered.
 * - fable-A taste / opus-A R13-4: the loading cards had no fill; the Admin view / Ops mode track was a half tint.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { MarketplaceReadinessData } from '@/hooks/useMarketplaceReadiness';

const state = vi.hoisted(() => ({
  readiness: undefined as unknown,
  live: true,
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: vi.fn() } }));
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
vi.mock('@/components/common/PermissionGuard', () => ({
  PermissionGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/hooks/useMarketplaceReadiness', () => ({
  useMarketplaceReadiness: () => ({ data: state.readiness, refetch: vi.fn() }),
  useMarketplaceFeeStatus: () => ({ data: { marketplace_visible: state.live, slug: 'demo-rentals' } }),
}));

import { FleetListingBanner } from '@/components/fleet/FleetListingBanner';
import { FleetMoreMenu } from '@/components/fleet/FleetMoreMenu';
import { TaskQueue } from '@/components/fleet/TaskQueue';
import { useListingBannerHidden } from '@/hooks/useListingBannerHidden';
import { LISTING_BANNER_HIDDEN_KEY, lowerListingBannerHiddenAt, readyUnpublishedCount } from '@/lib/fleetListingBanner';
import type { VehicleTask } from '@/hooks/useFleetTasks';

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');
const page = read('components/fleet/FleetPageEnhanced.tsx');

/** 54 cars: 19 on the site, `waiting` ready but not published, the rest not ready. */
const readinessWith = (waiting: number): MarketplaceReadinessData => ({
  team_id: 'team-1',
  ready: true,
  team_checks: {},
  ready_vehicle_count: 19,
  checked_at: '2026-12-03T00:00:00Z',
  vehicles: Array.from({ length: 54 }, (_, i) => ({
    id: `car-${i}`,
    label: `Car ${i}`,
    ready: i < 19 + waiting,
    marketplace_visible: i < 19,
  })),
});

/** The Fleet tab's wiring: the summary and the ⋯ menu, sharing one remembered "hidden" state. */
const FleetToolbar = ({ opsMode = false }: { opsMode?: boolean }) => {
  const banner = useListingBannerHidden('team-1', state.readiness as MarketplaceReadinessData | undefined);
  return (
    <>
      <FleetMoreMenu
        aria-label="More fleet actions"
        onImport={() => undefined}
        onRefresh={() => undefined}
        bookingSiteUrl={state.live ? 'https://book.example.test/demo-rentals' : null}
        onShowSummary={state.live && !opsMode && banner.hiddenAt !== undefined ? banner.show : undefined}
      />
      {!opsMode && <FleetListingBanner hiddenAtPublishable={banner.hiddenAt} onHide={banner.hide} />}
    </>
  );
};

const openMenu = () => fireEvent.keyDown(screen.getByRole('button', { name: 'More fleet actions' }), { key: 'Enter' });
const summary = () => screen.queryByText(/of 54 cars on your booking site/);
const classes = (el: Element) => el.className.split(/\s+/);

beforeEach(() => {
  localStorage.clear();
  state.readiness = readinessWith(3);
  state.live = true;
});

describe('the ⋯ menu brings a hidden booking-site summary back at a desk width (R13-1)', () => {
  it('draws the trigger at every width while the site is live; Import and Refresh are phone-only inside it', () => {
    render(<FleetToolbar />);
    const trigger = screen.getByRole('button', { name: 'More fleet actions' });
    expect(classes(trigger)).not.toContain('md:hidden');
    expect(classes(trigger)).toContain('h-10');
    openMenu();
    expect(classes(screen.getByRole('menuitem', { name: 'Import vehicles' }))).toContain('md:hidden');
    expect(classes(screen.getByRole('menuitem', { name: 'Refresh' }))).toContain('md:hidden');
    // The booking-site items carry no width class: they are there at 1440 as on a phone.
    expect(classes(screen.getByRole('menuitem', { name: 'View booking site' }))).not.toContain('md:hidden');
  });

  it('hide the summary, then the menu offers "Show booking site summary", and it brings it back', () => {
    render(<FleetToolbar />);
    expect(summary()).toBeInTheDocument();
    openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Show booking site summary' })).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    fireEvent.click(screen.getByRole('button', { name: 'Hide the booking site summary' }));
    expect(summary()).toBeNull();
    expect(JSON.parse(localStorage.getItem(LISTING_BANNER_HIDDEN_KEY) ?? '{}')).toEqual({ 'team-1': 3 });

    openMenu();
    const restore = screen.getByRole('menuitem', { name: 'Show booking site summary' });
    expect(classes(restore)).not.toContain('md:hidden');
    fireEvent.click(restore);
    expect(summary()).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(LISTING_BANNER_HIDDEN_KEY) ?? '{}')).toEqual({});
  });

  it('offers no restore in Ops mode, where the summary is not shown', () => {
    localStorage.setItem(LISTING_BANNER_HIDDEN_KEY, JSON.stringify({ 'team-1': 3 }));
    render(<FleetToolbar opsMode />);
    openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Show booking site summary' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'View booking site' })).toBeInTheDocument();
  });

  it('with no booking site, the trigger is phone-only again (never an empty menu at a desk)', () => {
    state.live = false;
    render(<FleetToolbar />);
    expect(classes(screen.getByRole('button', { name: 'More fleet actions' }))).toContain('md:hidden');
    openMenu();
    expect(screen.queryByRole('menuitem', { name: 'View booking site' })).toBeNull();
  });

  it('the Fleet page wires the menu and the summary to the same remembered state', () => {
    expect(page).toContain("import { FleetMoreMenu } from './FleetMoreMenu';");
    expect(page).not.toMatch(/className="h-10 w-10 md:hidden" aria-label="More fleet actions"/);
    expect(page).toContain('const listingBanner = useListingBannerHidden(currentTeam?.id, readiness);');
    expect(page).toContain(
      'onShowSummary={bookingSiteLive && !isOpsMode && listingBanner.hiddenAt !== undefined ? listingBanner.show : undefined}',
    );
    expect(page).toContain('hiddenAtPublishable={listingBanner.hiddenAt}');
    expect(page).toContain('onHide={listingBanner.hide}');
  });
});

describe('the hidden threshold follows the live count down (fable-A, opus-A taste)', () => {
  it('lowers the stored number when fewer ready cars are waiting, never raises it', () => {
    expect(lowerListingBannerHiddenAt(undefined, 4)).toBeUndefined();
    expect(lowerListingBannerHiddenAt(3, 1)).toBe(1);
    expect(lowerListingBannerHiddenAt(3, 0)).toBe(0);
    expect(lowerListingBannerHiddenAt(3, 3)).toBe(3);
    expect(lowerListingBannerHiddenAt(3, 5)).toBe(3);
  });

  it('counts ready cars that are not on the site yet', () => {
    expect(readyUnpublishedCount(readinessWith(3).vehicles)).toBe(3);
    expect(readyUnpublishedCount(readinessWith(0).vehicles)).toBe(0);
  });

  it('hidden with 3 waiting, 2 published elsewhere, then 1 new ready car: the summary comes back', () => {
    const view = render(<FleetToolbar />);
    fireEvent.click(screen.getByRole('button', { name: 'Hide the booking site summary' }));
    expect(summary()).toBeNull();

    state.readiness = readinessWith(1); // two published from Edit vehicle
    view.rerender(<FleetToolbar />);
    expect(summary()).toBeNull();
    expect(JSON.parse(localStorage.getItem(LISTING_BANNER_HIDDEN_KEY) ?? '{}')).toEqual({ 'team-1': 1 });

    state.readiness = readinessWith(2); // something new is waiting
    view.rerender(<FleetToolbar />);
    expect(summary()).toBeInTheDocument();
  });

  it("ignores another team's readiness while a team switch loads", () => {
    localStorage.setItem(LISTING_BANNER_HIDDEN_KEY, JSON.stringify({ 'team-1': 3 }));
    state.readiness = { ...readinessWith(0), team_id: 'team-2' };
    render(<FleetToolbar />);
    expect(JSON.parse(localStorage.getItem(LISTING_BANNER_HIDDEN_KEY) ?? '{}')).toEqual({ 'team-1': 3 });
  });
});

describe('the folded task heading names its list only while the list exists (opus-A taste)', () => {
  const task = { id: 't1', title: 'Wash', priority: 'urgent', status: 'pending', task_type: 'wash', vehicle_id: 'car-1' } as unknown as VehicleTask;
  const queue = (defaultOpen: boolean) =>
    render(
      <TaskQueue
        tasks={[task]}
        vehicleMap={{ 'car-1': { name: 'Porsche 911' } }}
        onCompleteTask={() => undefined}
        onClaimTask={() => undefined}
        onViewTask={() => undefined}
        title="Unassigned tasks"
        collapsible
        storageKey="test.council14.tasks"
        defaultOpen={defaultOpen}
      />,
    );

  it('folded: aria-expanded false and no aria-controls; opened: aria-controls points at the rendered list', () => {
    queue(false);
    const toggle = screen.getByRole('button', { name: /Unassigned tasks/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).not.toHaveAttribute('aria-controls');
    fireEvent.click(toggle);
    const id = toggle.getAttribute('aria-controls');
    expect(id).toBeTruthy();
    expect(document.getElementById(id as string)).not.toBeNull();
  });
});

describe('Fleet surfaces on the grey page (fable-A taste, opus-A R13-4)', () => {
  it('loading cards are white cards with the full edge, in the vehicle card shape', () => {
    const loading = page.slice(page.indexOf('{loading ? ('), page.indexOf(') : (', page.indexOf('{loading ? (')));
    expect(loading).toContain('className="overflow-hidden rounded-xl border bg-card"');
    expect(loading).not.toContain('border-border/50');
  });

  it('the Admin view / Ops mode track is the full muted tint, not a half one', () => {
    expect(page).toContain('className="inline-flex items-center gap-1 rounded-lg bg-muted lg:border lg:p-[3px]" role="group" aria-label="Fleet view"');
    expect(page).not.toContain('bg-muted/50 lg:border');
  });
});
