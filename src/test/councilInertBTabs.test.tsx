import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PulseEnhanced } from '@/components/dashboard/PulseEnhanced';
import { CoreEnhanced } from '@/components/dashboard/CoreEnhanced';

// Council round 1, owner decision: a control that looks real but does nothing is hidden until it is real.
// Rendered here: the Pulse tab bar for a real team and for a demo team, a switch from a demo team to a real one
// while a sample-data tab is open, and the FleetCopilot tab bar without the settings nothing read.

const team = vi.hoisted(() => ({
  current: { id: 'team-1', is_demo_account: false } as { id: string; is_demo_account?: boolean | null } | null,
}));
vi.mock('@/contexts/TeamContext', () => ({
  useTeam: () => ({ currentTeam: team.current, selectedLocationId: 'all', currentLocation: null, locations: [] }),
}));
vi.mock('@/hooks/useLocationFilteredFleet', () => ({
  useLocationFilteredFleet: () => ({ vehicles: [], bookings: [], loading: false }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/integrations/supabase/client', () => {
  const rows = { data: [], error: null };
  const query: Record<string, unknown> = {};
  for (const step of ['select', 'eq', 'order']) query[step] = () => query;
  query.limit = async () => rows;
  return { supabase: { from: () => query } };
});

// The tab bodies are not under test: each is a marker, so a test can tell which one is on screen.
vi.mock('@/components/dashboard/pulse/HappeningNow', () => ({ HappeningNow: () => <div>body:now</div> }));
vi.mock('@/components/dashboard/pulse/AttentionRequiredTab', () => ({
  AttentionRequiredTab: () => <div>body:attention</div>,
}));
vi.mock('@/components/dashboard/pulse/TelematicsTab', () => ({ TelematicsTab: () => <div>body:telematics</div> }));
vi.mock('@/components/dashboard/pulse/FleetMapTab', () => ({ FleetMapTab: () => <div>body:map</div> }));
vi.mock('@/components/common/AskRariQuickAction', () => ({ AskRariQuickAction: () => null }));
vi.mock('@/components/rari/RariVoiceInterface', () => ({ RariVoiceInterface: () => <div>body:rari</div> }));
vi.mock('@/components/dialogs/AddVehicleDialog', () => ({ AddVehicleDialog: () => null }));
vi.mock('@/components/dialogs/NewBookingDialog', () => ({ NewBookingDialog: () => null }));
vi.mock('@/components/dialogs/ScheduleMaintenanceDialog', () => ({ ScheduleMaintenanceDialog: () => null }));
vi.mock('@/components/dialogs/SendMessageDialog', () => ({ SendMessageDialog: () => null }));
vi.mock('@/components/dialogs/GenerateReportDialog', () => ({ GenerateReportDialog: () => null }));
vi.mock('@/components/dialogs/PriceOptimizationDialog', () => ({ PriceOptimizationDialog: () => null }));

// Radix tabs switch on mouse down, not on click.
const openTab = (name: RegExp) => fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0 });
const tabNames = () => screen.getAllByRole('tab').map((tab) => tab.getAttribute('data-tab'));
const pulse = () => (
  <MemoryRouter>
    <PulseEnhanced />
  </MemoryRouter>
);

describe('Pulse tab bar', () => {
  beforeEach(() => {
    team.current = { id: 'team-1', is_demo_account: false };
  });

  it('a real team is not offered Telematics or Fleet Map', () => {
    render(pulse());
    expect(tabNames()).toEqual(['now', 'attention']);
    expect(screen.queryByText('Telematics')).toBeNull();
    expect(screen.queryByText(/Fleet map/i)).toBeNull();
    expect(screen.getByText('body:now')).toBeInTheDocument();
  });

  it('a demo team keeps both sample-data tabs and can open them', () => {
    team.current = { id: 'team-demo', is_demo_account: true };
    render(pulse());
    expect(tabNames()).toEqual(['now', 'attention', 'telematics', 'map']);

    openTab(/Fleet map/);
    expect(screen.getByText('body:map')).toBeInTheDocument();
    openTab(/Telematics/);
    expect(screen.getByText('body:telematics')).toBeInTheDocument();
  });

  it('switching from a demo team to a real one on a sample-data tab lands on the first tab, not an empty page', () => {
    team.current = { id: 'team-demo', is_demo_account: true };
    const view = render(pulse());
    openTab(/Fleet map/);
    expect(screen.getByText('body:map')).toBeInTheDocument();

    team.current = { id: 'team-1', is_demo_account: false };
    view.rerender(pulse());

    expect(tabNames()).toEqual(['now', 'attention']);
    expect(screen.queryByText('body:map')).toBeNull();
    expect(screen.getByText('body:now')).toBeInTheDocument();
    expect(screen.getByRole('tab', { selected: true }).getAttribute('data-tab')).toBe('now');
  });
});

describe('FleetCopilot tab bar', () => {
  it('has no settings tab: nothing read the settings it saved', async () => {
    render(
      <MemoryRouter>
        <CoreEnhanced />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getAllByRole('tab').length).toBeGreaterThan(0));
    expect(tabNames()).toEqual(['rari', 'insights']);
    expect(screen.queryByText('AI Settings')).toBeNull();
    expect(screen.queryByText('Auto-Confirm Bookings')).toBeNull();
    expect(screen.queryByText('Dynamic Pricing')).toBeNull();
  });
});
