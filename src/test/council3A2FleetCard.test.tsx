import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FleetVehicleCard } from '@/components/fleet/FleetVehicleCard';

vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: null }) }));
vi.mock('@/components/common/PermissionGuard', () => ({
  PermissionGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Council round 3, area A2 (fleet card): one status per card, the booking-site note only when the
// car is the exception, and no second line that repeats the name.
const vehicle = {
  id: 'v1',
  name: '2024 Acme Roadster',
  make: 'Acme',
  model: 'Roadster',
  year: 2024,
  status: 'available',
  ops_status: 'needs_fuel',
  current_rate: 900,
  marketplace_visible: true,
};

const handlers = () => ({
  onEditPrice: vi.fn(),
  onCreateTask: vi.fn(),
  onViewDetails: vi.fn(),
  onStatusChange: vi.fn(),
});

const layouts = [
  { name: 'grid', props: { viewMode: 'grid' as const } },
  { name: 'list', props: { viewMode: 'list' as const } },
  { name: 'ops', props: { isOpsMode: true } },
];

describe('fleet card status', () => {
  it.each(layouts)('$name: shows the ops status once and no availability chip beside it', ({ props }) => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} {...props} marketplaceLive />);
    expect(screen.getAllByText('Needs fuel')).toHaveLength(1);
    expect(screen.queryByText('Available')).not.toBeInTheDocument();
  });

  it.each(layouts)('$name: does not say "On booking site" for a car that is listed like the rest', ({ props }) => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} {...props} marketplaceLive />);
    expect(screen.queryByText(/on booking site/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/hidden from site/i)).not.toBeInTheDocument();
  });

  it('names the booking-site state when the car is hidden from a live site', () => {
    render(
      <FleetVehicleCard
        vehicle={{ ...vehicle, marketplace_visible: false }}
        {...handlers()}
        viewMode="grid"
        marketplaceLive
        listingBlocker="Needs a photo"
      />,
    );
    expect(screen.getByText('Hidden from site: needs a photo')).toBeInTheDocument();
  });

  it('lets an out-of-service car lead, with the ops status as a plain note', () => {
    render(
      <FleetVehicleCard vehicle={vehicle} {...handlers()} viewMode="grid" outOfServiceUntil="2026-03-04T12:00:00" />,
    );
    expect(screen.getByText(/^Out of service · back /)).toBeInTheDocument();
    const note = screen.getByText('Needs fuel');
    expect(note.className).not.toMatch(/text-(warning|success|destructive|primary)/);
  });

  it('falls back to availability when no ops status is set', () => {
    render(<FleetVehicleCard vehicle={{ ...vehicle, ops_status: null }} {...handlers()} viewMode="grid" />);
    expect(screen.getByText('Available')).toBeInTheDocument();
  });
});

describe('fleet card name', () => {
  it.each(layouts)('$name: drops the line that only repeats the name', ({ props }) => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} {...props} />);
    expect(screen.getAllByText(/Acme Roadster/)).toHaveLength(1);
  });

  it('keeps the line under a nickname', () => {
    render(<FleetVehicleCard vehicle={{ ...vehicle, name: 'Track car' }} {...handlers()} viewMode="grid" />);
    expect(screen.getByText('2024 Acme Roadster')).toBeInTheDocument();
  });
});

describe('fleet card touch targets', () => {
  it.each([layouts[0], layouts[1]])('$name: the menu and the select box are 40 px until lg', ({ props }) => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} {...props} onSelectChange={() => {}} />);
    const menu = screen.getByRole('button', { name: 'Actions for 2024 Acme Roadster' });
    expect(menu.className).toMatch(/\bh-10\b/);
    expect(menu.className).toMatch(/\blg:h-8\b/);
    expect(menu.className).not.toMatch(/\bsm:h-/);

    const box = screen.getByRole('checkbox', { name: 'Select 2024 Acme Roadster' });
    const pad = box.closest('label');
    expect(pad?.className).toMatch(/\bh-10\b/);
    expect(pad?.className).toMatch(/\bw-10\b/);
    expect(pad?.className).toMatch(/\blg:h-6\b/);
  });
});
