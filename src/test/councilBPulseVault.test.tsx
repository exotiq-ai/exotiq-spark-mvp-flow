import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TodaySnapshot } from '@/components/dashboard/pulse/TodaySnapshot';
import { VehiclesOutNow } from '@/components/dashboard/pulse/VehiclesOutNow';
import { FleetStatusDonut } from '@/components/charts/FleetStatusDonut';
import { ComplianceStackedBar } from '@/components/charts/ComplianceStackedBar';

// Council round 1, area B: Pulse → Happening Now said "Vehicles Out 0 of 54" and, lower down, "Vehicles Out 3";
// Vault → Documents showed 65% and 38% compliance on one screen. Rendered together here, the counts must agree.

const HOUR = 60 * 60 * 1000;
const iso = (hoursFromNow: number) => new Date(Date.now() + hoursFromNow * HOUR).toISOString();

const fleet = vi.hoisted(() => ({
  current: { vehicles: [], bookings: [], payments: [], documents: [] } as Record<string, unknown[]>,
}));
vi.mock('@/hooks/useLocationFilteredFleet', () => ({ useLocationFilteredFleet: () => fleet.current }));

const vehicles = [
  { id: 'v1', make: 'Audi', model: 'S8', status: 'available' },
  { id: 'v2', make: 'Audi', model: 'R8', status: 'available' },
  { id: 'v3', make: 'BMW', model: 'M4', status: 'available' },
  { id: 'v4', make: 'Ford', model: 'GT', status: 'maintenance' },
  { id: 'v5', make: 'Kia', model: 'EV9', status: 'available' },
];
const booking = (id: string, vehicle_id: string, status: string, start: number, end: number) => ({
  id,
  vehicle_id,
  status,
  start_date: iso(start),
  end_date: iso(end),
  customer_name: `Renter ${id}`,
});

const renderPulse = () =>
  render(
    <MemoryRouter>
      <TodaySnapshot />
      <FleetStatusDonut />
      <VehiclesOutNow />
    </MemoryRouter>,
  );

describe('Pulse → Happening Now: one answer to "how many cars are out"', () => {
  beforeEach(() => localStorage.clear());

  it('late returns are out (round 4), listed once under their own heading, and never "available"', () => {
    fleet.current = {
      vehicles,
      payments: [],
      documents: [],
      // Three checked-out rentals whose return time passed two days ago and that were never closed.
      bookings: [
        booking('late-1', 'v1', 'active', -120, -48),
        booking('late-2', 'v2', 'active', -120, -50),
        booking('late-3', 'v3', 'active', -200, -60),
      ],
    };
    renderPulse();

    // Tile, donut and list agree: three cars are out, all of them late; none is on rent and none available
    // beyond the one free car.
    expect(screen.getByText('of 5 · 3 late')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '0 On rent. Open Bookings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3 Late. Open Pulse' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 Available. Open Fleet' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 Maintenance. Open Fleet maintenance' })).toBeInTheDocument();
    expect(screen.getByText('No cars on rent right now.')).toBeInTheDocument();

    // The three late cars are listed once, under their own heading; "On rent" is a flat section, not a card.
    expect(screen.getAllByRole('heading', { name: 'On rent' })).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Late returns' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Late: .* late\. View booking/ })).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /^(Collapse|Expand) / })).not.toBeInTheDocument();
  });

  it('a car on rent is counted the same in the tile, the donut and the list', () => {
    fleet.current = {
      vehicles,
      payments: [],
      documents: [],
      bookings: [booking('out-1', 'v1', 'active', -5, 30), booking('out-2', 'v5', 'confirmed', -2, 1)],
    };
    renderPulse();
    expect(screen.getByRole('button', { name: '2 On rent. Open Bookings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2 Available. Open Fleet' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /View booking$/ })).toHaveLength(2);
    expect(screen.queryByRole('heading', { name: 'Late returns' })).not.toBeInTheDocument();
    // Tiles are plain text unless they lead somewhere; the ones that do are real buttons.
    expect(screen.getByRole('button', { name: /^Pickups today/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Vehicles out/ })).not.toBeInTheDocument();
  });
});

describe('Vault → Documents: one compliance score', () => {
  it('states one percentage and names expired apart from expiring', () => {
    fleet.current = {
      vehicles: [],
      bookings: [],
      payments: [],
      documents: [
        { id: 'd1', type: 'insurance', expires_at: iso(-24 * 40) },
        { id: 'd2', type: 'insurance', expires_at: iso(-24 * 2) },
        { id: 'd3', type: 'registration', expires_at: iso(24 * 300) },
        { id: 'd4', type: 'registration', expires_at: iso(24 * 10) },
        { id: 'd5', type: 'rental_agreement', expires_at: null },
        { id: 'd6', type: 'invoice', expires_at: null },
      ],
    };
    render(<ComplianceStackedBar />);
    const block = screen.getByRole('region', { name: 'Compliance overview' });
    expect(within(block).getByText('25% compliant')).toBeInTheDocument();
    expect(within(block).getByText(/1 of 4 documents/)).toBeInTheDocument();
    // Insurance is expired, not "expiring".
    // Round 5: the summary line is an InlineList, so its "2 expired" is a part of its own beside the row's.
    expect(within(block).getAllByText('2 expired')).toHaveLength(2);
    expect(within(block).getByText('1 expiring')).toBeInTheDocument();
    expect(within(block).getByText('Critical')).toBeInTheDocument();
    expect(block.textContent?.match(/\d+% compliant/g)).toHaveLength(1);
  });
});
