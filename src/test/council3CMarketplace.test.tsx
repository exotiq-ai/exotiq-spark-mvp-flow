import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MarketplaceSection } from '@/components/dashboard/settings/MarketplaceSection';

// Council round 2, area C (Opus N9 / Fable F22): the go-live checklist counts the platform fee, folds to its
// heading line alone when finished, and each not-ready vehicle says what it is missing.

const state = vi.hoisted(() => ({
  checks: {} as Record<string, boolean>,
  fee: {} as Record<string, unknown>,
  vehicles: [] as Record<string, unknown>[],
}));

vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ isOwnerOrAdmin: true }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: async () => ({ error: null }) } }));
vi.mock('@/hooks/useMarketplaceReadiness', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useMarketplaceReadiness')>();
  return {
    ...actual,
    useMarketplaceReadiness: () => ({
      data: {
        team_id: 'team-1',
        ready: true,
        team_checks: state.checks,
        vehicles: state.vehicles,
        ready_vehicle_count: state.vehicles.filter((v) => v.ready).length,
        checked_at: '2026-11-12T12:00:00Z',
      },
      isLoading: false,
      error: null,
      refetch: () => {},
    }),
    useMarketplaceFeeStatus: () => ({ data: state.fee, refetch: async () => {} }),
  };
});

const marketplace = () =>
  render(
    <MemoryRouter>
      <MarketplaceSection />
    </MemoryRouter>,
  );

const checklistSection = () =>
  screen.getByRole('heading', { name: 'Go-live checklist' }).closest('section') as HTMLElement;

beforeEach(() => {
  state.checks = { stripe_charges_enabled: true, logo_set: true, has_ready_vehicle: true };
  state.fee = {
    marketplace_visible: true,
    marketplace_request_status: 'approved',
    platform_fee_confirmed_at: '2026-10-01T00:00:00Z',
    platform_fee_percent: 10,
    slug: 'example-rentals',
  };
  state.vehicles = [];
});

describe('Settings → Marketplace: go-live checklist', () => {
  it('finished and live: one heading line, with the fee in the count, no bar and no leftover row', () => {
    marketplace();
    const section = checklistSection();
    expect(within(section).getByText('4/4 complete')).toBeInTheDocument();
    expect(within(section).queryByRole('progressbar')).toBeNull();
    expect(within(section).queryByText('Platform fee acknowledged')).toBeNull();
    expect(section.querySelector('.rounded-xl')).toBeNull();
  });

  it('"Show" opens the whole list, the platform fee as its last line', () => {
    marketplace();
    const section = checklistSection();
    fireEvent.click(within(section).getByRole('button', { name: 'Show' }));
    expect(within(section).getByText('Platform fee acknowledged')).toBeInTheDocument();
    expect(within(section).getByText('10.00%')).toBeInTheDocument();
    expect(within(section).queryByRole('progressbar')).toBeNull();
  });

  it('unfinished: the bar, every line, and a count that includes the unconfirmed fee', () => {
    state.fee = { marketplace_visible: false, marketplace_request_status: null, platform_fee_confirmed_at: null };
    marketplace();
    const section = checklistSection();
    expect(within(section).getByText('3/4 complete')).toBeInTheDocument();
    expect(within(section).getByRole('progressbar')).toBeInTheDocument();
    expect(within(section).getByText('Platform fee acknowledged')).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: 'Show' })).toBeNull();
    expect(within(section).getByRole('button', { name: 'Request marketplace review' })).toBeInTheDocument();
  });
});

describe('Settings → Marketplace: vehicles', () => {
  it('says on the row what a not-ready vehicle is missing, and uses the shared filter chips', () => {
    state.vehicles = [
      { id: 'v1', label: 'Test Roadster', ready: false, marketplace_visible: true, checks: { hero_photo_set: false, rate_set: true, location_set: false } },
      { id: 'v2', label: 'Sample Coupe', ready: true, marketplace_visible: true, checks: { hero_photo_set: true } },
    ];
    marketplace();
    expect(screen.getByText('Needs: hero photo, pickup location')).toBeInTheDocument();
    const chips = within(screen.getByRole('group', { name: 'Vehicles to show' })).getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual(['Not ready 1', 'All 2']);
    expect(chips[0]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Sample Coupe')).toBeNull();
    fireEvent.click(chips[1]);
    expect(screen.getByText('Sample Coupe')).toBeInTheDocument();
  });
});
