import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FleetVehicleCard } from '@/components/fleet/FleetVehicleCard';

vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: null }) }));
vi.mock('@/components/common/PermissionGuard', () => ({
  PermissionGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Council round 4, area A2 (fleet card): a car in the shop is never offered a handover, task counts
// are red only when a task needs attention, the detail line never opens on a stray dot, cards fill
// their grid cell, and the select box is quiet on the photo.
const vehicle = {
  id: 'v1',
  name: 'Track car',
  make: 'Acme',
  model: 'Roadster',
  year: 2024,
  status: 'available',
  ops_status: 'clean_ready',
  current_rate: 900,
  license_plate: 'TEST123',
  marketplace_visible: true,
};

const handlers = () => ({
  onEditPrice: vi.fn(),
  onCreateTask: vi.fn(),
  onViewDetails: vi.fn(),
  onStatusChange: vi.fn(),
});

describe('ops quick actions', () => {
  it('offers "Mark ready for pickup" for a clean car that can be rented', () => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} isOpsMode />);
    expect(screen.getByRole('button', { name: /Mark ready for pickup/ })).toBeInTheDocument();
  });

  it('never offers it for an out-of-service car, but keeps the task button', () => {
    render(
      <FleetVehicleCard vehicle={vehicle} {...handlers()} isOpsMode outOfServiceUntil="2026-12-20T00:00:00Z" />,
    );
    expect(screen.queryByRole('button', { name: /Mark ready for pickup/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New task for Track car' })).toBeInTheDocument();
  });
});

describe('task count', () => {
  it('is a quiet count for routine tasks', () => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} viewMode="grid" taskCount={1} />);
    const badge = screen.getByText('1 task');
    expect(badge.className).not.toMatch(/bg-destructive\b/);
  });

  it('is red when a task is overdue or urgent', () => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} viewMode="grid" taskCount={2} taskNeedsAttention />);
    // Red words on an opaque ground over the photo (round 6: the 10 % tint vanished on dark photos).
    expect(screen.getByText('2 tasks').className).toMatch(/text-destructive-text/);
  });
});

describe('grid card', () => {
  it('starts the detail line with the plate when nothing comes before it', () => {
    const { container } = render(<FleetVehicleCard vehicle={{ ...vehicle, ops_status: null }} {...handlers()} viewMode="grid" />);
    const plate = screen.getByText('TEST123');
    const line = plate.closest('div.flex-wrap') as HTMLElement;
    expect(line.textContent?.trim().startsWith('·')).toBe(false);
    expect(container.textContent).not.toMatch(/·\s*TEST123/);
  });

  it('fills its grid cell so a row of cards ends on one line', () => {
    const { container } = render(<FleetVehicleCard vehicle={vehicle} {...handlers()} viewMode="grid" />);
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.className).toMatch(/\bh-full\b/);
    expect((outer.firstElementChild as HTMLElement).className).toMatch(/\bh-full\b/);
  });

  it('keeps the 40 px select area transparent and paints only the small box', () => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} viewMode="grid" onSelectChange={() => {}} />);
    const label = screen.getByRole('checkbox', { name: 'Select Track car' }).closest('label') as HTMLElement;
    expect(label.className).not.toMatch(/bg-background|shadow/);
    expect(label.className).toMatch(/\bh-10\b/);
  });

  it('does not make the car name a heading', () => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} viewMode="grid" />);
    expect(screen.queryByRole('heading', { name: 'Track car' })).not.toBeInTheDocument();
  });
});
