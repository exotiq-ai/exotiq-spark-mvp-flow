/**
 * Council round 6, area A2 (Fleet): the attention task badge is readable on a dark photo, a phone card
 * shows the whole car name, the grid card's name is a 40 px target on a tablet, unassigned tasks come
 * before the cars in Admin view, and the view switch is no taller than the buttons beside it.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { FleetVehicleCard } from '@/components/fleet/FleetVehicleCard';

vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: null }) }));
vi.mock('@/components/common/PermissionGuard', () => ({
  PermissionGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

const vehicle = {
  id: 'v1',
  name: 'Grand Tourer Superleggera Volante',
  make: 'Acme',
  model: 'Tourer',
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

const opaque = /(^|\s)bg-background(\/9\d)?(\s|$)/;

describe('task badge over a car photo (sonnet R5-1, opus R5-1, fable R5-3)', () => {
  it('the attention badge has an opaque ground and red words on the grid card', () => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} viewMode="grid" taskCount={2} taskNeedsAttention />);
    const badge = screen.getByText('2 tasks');
    expect(badge.className).toMatch(opaque);
    expect(badge.className).toMatch(/text-destructive-text/);
    expect(badge.className).not.toMatch(/bg-destructive\/10/);
  });

  it('the routine badge stays opaque and quiet', () => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} viewMode="grid" taskCount={1} />);
    expect(screen.getByText('1 task').className).toMatch(opaque);
  });

  it('the phone card thumbnail badge is opaque too', () => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} isOpsMode taskCount={3} taskNeedsAttention />);
    const badge = screen.getByLabelText('3 tasks, needs attention');
    expect(badge.className).toMatch(opaque);
    expect(badge.className).not.toMatch(/bg-destructive\/10/);
  });
});

describe('car names (sonnet R5-2, fable R5-7, sonnet R5-4)', () => {
  it('the phone card shows the whole name, unclamped', () => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} isOpsMode />);
    const name = screen.getAllByText(vehicle.name).find((el) => el.tagName === 'P');
    expect(name?.className).not.toMatch(/line-clamp/);
  });

  it('the grid card name button is a 40 px target below lg without a taller line', () => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} viewMode="grid" />);
    const name = screen.getByText(vehicle.name);
    const button = name.closest('button');
    expect(button?.className).toContain('py-2.5 -my-2.5 lg:py-0 lg:my-0');
    // The clamp is on the inner span, so the padding never shows a third line.
    expect(name.className).toContain('line-clamp-2');
  });
});

describe('Fleet page layout (opus R5-4, fable R5-6)', () => {
  const src = read('components/fleet/FleetPageEnhanced.tsx');

  it('puts Unassigned tasks above the filters and the cars in Admin view', () => {
    expect(src.indexOf('title="Unassigned tasks"')).toBeGreaterThan(-1);
    expect(src.indexOf('title="Unassigned tasks"')).toBeLessThan(src.indexOf('<FleetFilters\n'));
  });

  it('keeps the view switch at 40 px overall from lg (3 px frame + 32 px options + border)', () => {
    expect(src).toContain('lg:border lg:p-[3px]');
    expect(src).toContain('h-10 lg:h-8');
    expect(src).not.toContain('lg:min-h-[32px]');
  });
});
