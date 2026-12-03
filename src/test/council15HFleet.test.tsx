/**
 * Council round 14 → 15, area H (Fleet → booking-site summary).
 * - opus-A R14-5: hiding the summary gave no feedback, no undo and no pointer to where it went. A toast now says
 *   where it can be shown again, with Undo. The ⋯ menu also copies the site's link, the summary's other job.
 * - fable-A R14-1: "Show booking site summary" stayed in the ⋯ menu after the summary came back by itself (a new
 *   ready car), and the summary disappeared again after "Publish all ready". The stored number is cleared once
 *   the summary is back.
 * - sonnet-A F1: the summary's "View site" opened a tab without 'noopener', unlike the menu's item.
 */
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { MarketplaceReadinessData } from '@/hooks/useMarketplaceReadiness';

const state = vi.hoisted(() => ({
  readiness: undefined as unknown,
  live: true,
}));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));

vi.mock('sonner', () => ({ toast }));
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
import { useListingBannerHidden } from '@/hooks/useListingBannerHidden';
import { LISTING_BANNER_HIDDEN_KEY, settledListingBannerHiddenAt } from '@/lib/fleetListingBanner';
import { renterStorefrontUrl } from '@/lib/renterApp';

/** The page passes the menu the same address the summary opens. */
const SITE = renterStorefrontUrl('demo-rentals');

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

/** The Fleet tab's wiring (FleetPageEnhanced): the summary and the ⋯ menu share one remembered state. */
const FleetToolbar = () => {
  const banner = useListingBannerHidden('team-1', state.readiness as MarketplaceReadinessData | undefined);
  return (
    <>
      <FleetMoreMenu
        aria-label="More fleet actions"
        onImport={() => undefined}
        onRefresh={() => undefined}
        bookingSiteUrl={state.live ? SITE : null}
        onShowSummary={state.live && banner.hiddenAt !== undefined ? banner.show : undefined}
      />
      <FleetListingBanner hiddenAtPublishable={banner.hiddenAt} onHide={banner.hide} />
    </>
  );
};

const openMenu = () => fireEvent.keyDown(screen.getByRole('button', { name: 'More fleet actions' }), { key: 'Enter' });
const closeMenu = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
const summary = () => screen.queryByText(/of 54 cars on your booking site/);
const stored = () => JSON.parse(localStorage.getItem(LISTING_BANNER_HIDDEN_KEY) ?? '{}');

beforeEach(() => {
  localStorage.clear();
  toast.mockClear();
  toast.success.mockClear();
  toast.error.mockClear();
  state.readiness = readinessWith(3);
  state.live = true;
});

describe('hiding the summary says where it went, with Undo (opus-A R14-5)', () => {
  it('shows "Booking site summary hidden. Show it again from ⋯" with an Undo that brings it back', () => {
    render(<FleetToolbar />);
    fireEvent.click(screen.getByRole('button', { name: 'Hide the booking site summary' }));
    expect(summary()).toBeNull();

    expect(toast).toHaveBeenCalledTimes(1);
    const [message, options] = toast.mock.calls[0] as [string, { action: { label: string; onClick: () => void } }];
    expect(message).toBe('Booking site summary hidden. Show it again from ⋯');
    expect(options.action.label).toBe('Undo');

    act(() => options.action.onClick());
    expect(summary()).toBeInTheDocument();
    expect(stored()).toEqual({});
  });
});

describe('the ⋯ menu copies the booking site link (opus-A R14-5)', () => {
  it('offers "Copy booking site link" while the site is live, beside "View booking site"', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<FleetToolbar />);
    openMenu();
    expect(screen.getByRole('menuitem', { name: 'View booking site' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy booking site link' }));
    expect(writeText).toHaveBeenCalledWith(SITE);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Booking site link copied'));
  });

  it('says so when the link cannot be copied', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true });
    render(<FleetToolbar />);
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy booking site link' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Could not copy the link'));
  });

  it('has no copy item when there is no booking site', () => {
    state.live = false;
    render(<FleetToolbar />);
    openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Copy booking site link' })).toBeNull();
  });
});

describe('"Show booking site summary" only while it is really hidden (fable-A R14-1)', () => {
  it('the stored number is cleared once more cars are waiting, lowered when fewer, kept otherwise', () => {
    expect(settledListingBannerHiddenAt(undefined, 4)).toBeUndefined();
    expect(settledListingBannerHiddenAt(0, 1)).toBeUndefined();
    expect(settledListingBannerHiddenAt(3, 5)).toBeUndefined();
    expect(settledListingBannerHiddenAt(3, 3)).toBe(3);
    expect(settledListingBannerHiddenAt(3, 1)).toBe(1);
    expect(settledListingBannerHiddenAt(3, 0)).toBe(0);
  });

  it('hidden at 0, one car becomes ready: the summary is back and the menu no longer offers to show it', () => {
    state.readiness = readinessWith(0);
    const view = render(<FleetToolbar />);
    fireEvent.click(screen.getByRole('button', { name: 'Hide the booking site summary' }));
    expect(summary()).toBeNull();
    openMenu();
    expect(screen.getByRole('menuitem', { name: 'Show booking site summary' })).toBeInTheDocument();
    closeMenu();

    state.readiness = readinessWith(1);
    view.rerender(<FleetToolbar />);
    expect(summary()).toBeInTheDocument();
    expect(stored()).toEqual({});
    openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Show booking site summary' })).toBeNull();
    closeMenu();

    // "Publish all ready" takes the count back to 0: the summary stays, it does not vanish again on its own.
    state.readiness = readinessWith(0);
    view.rerender(<FleetToolbar />);
    expect(summary()).toBeInTheDocument();
  });
});

describe('the summary opens the booking site without a window.opener (sonnet-A F1)', () => {
  it("passes 'noopener', as the ⋯ menu's item does", () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<FleetToolbar />);
    fireEvent.click(screen.getByRole('button', { name: 'View site' }));
    expect(open).toHaveBeenCalledWith(SITE, '_blank', 'noopener');
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'View booking site' }));
    expect(open).toHaveBeenLastCalledWith(SITE, '_blank', 'noopener');
    open.mockRestore();
  });
});
