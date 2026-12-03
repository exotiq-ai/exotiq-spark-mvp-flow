/**
 * Council round 9, area A (fable R8-1): Fleet's search row wraps as two units, never inside the filters.
 * From lg the filters (search, Filters, sort, grid/list) keep a one-line floor and the view group (Admin view /
 * Ops mode, Import, Refresh) moves to its own line when both do not fit; the "N selected / Move to trash" bar is
 * a full-width line of its own under them, so ticking a car never moves the controls above it.
 */
import React from 'react';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { DEFAULT_FLEET_FILTERS, FleetFilters, type FleetFacets } from '@/components/fleet/FleetFilters';

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

const facets: FleetFacets = {
  locations: [],
  makes: [],
  ownership: [],
  yearBounds: null,
  rateBounds: null,
  mileageBounds: null,
};

const renderFilters = (isOpsMode = false) =>
  render(
    <FleetFilters
      filters={DEFAULT_FLEET_FILTERS}
      onFiltersChange={() => {}}
      viewMode="grid"
      onViewModeChange={() => {}}
      vehicleCount={9}
      filteredCount={9}
      facets={facets}
      isOpsMode={isOpsMode}
    />,
  );

const classesOf = (el: Element | null) => (el?.getAttribute('class') ?? '').split(/\s+/);

describe("the filters keep one line from lg (fable R8-1)", () => {
  it('the control bar wraps below lg and never from lg', () => {
    renderFilters();
    const bar = screen.getByLabelText('Search vehicles').closest('div.relative')?.parentElement ?? null;
    const c = classesOf(bar);
    expect(c).toContain('flex-wrap');
    expect(c).toContain('lg:flex-nowrap');
    // The four controls are all in that one bar.
    expect(bar?.querySelector('[aria-label="Sort vehicles"]')).not.toBeNull();
    expect(bar?.querySelector('[aria-label="Vehicle layout"]')).not.toBeNull();
    expect(bar?.textContent).toContain('Filters');
  });

  it('the filters block grows from a one-line floor of 36rem from lg, and fills the width below lg', () => {
    renderFilters();
    const root = screen.getByLabelText('Search vehicles').closest('div.relative')?.parentElement?.parentElement ?? null;
    const c = classesOf(root);
    expect(c).toContain('w-full');
    expect(c).toContain('lg:w-auto');
    expect(c).toContain('lg:grow');
    expect(c).toContain('lg:basis-[36rem]');
    expect(c).toContain('lg:min-w-[min(100%,36rem)]');
  });

  it('the floor holds the widest one-line bar: search 200 + Filters with a count 125 + sort 140 + grid/list 74 + gaps 24', () => {
    // 563 px is under 36rem (576 px); the arithmetic is kept here so a wider control has to revisit it.
    expect(200 + 125 + 140 + 74 + 3 * 8).toBeLessThanOrEqual(36 * 16);
  });

  it('Ops mode draws the same bar without the grid/list switch', () => {
    renderFilters(true);
    expect(screen.queryByLabelText('Vehicle layout')).toBeNull();
    expect(screen.getByLabelText('Sort vehicles')).toBeInTheDocument();
  });
});

describe("Fleet's search row wraps as two units, and the selection bar has its own line (fable R8-1)", () => {
  const src = read('components/fleet/FleetPageEnhanced.tsx');
  const fleetTab = src.slice(src.indexOf('<TabsContent value="fleet"'), src.indexOf('<TabsContent value="pricing"'));
  const rowStart = fleetTab.lastIndexOf('<div className=', fleetTab.indexOf('<FleetFilters'));
  const rowOpen = fleetTab.slice(rowStart, fleetTab.indexOf('>', rowStart));
  const rowBody = fleetTab.slice(rowStart, fleetTab.indexOf('{/* Vehicle Grid/List */}'));

  it('the row is a column on a phone and a wrapping row from sm', () => {
    expect(rowOpen).toContain('flex flex-col');
    expect(rowOpen).toContain('sm:flex-row');
    expect(rowOpen).toContain('sm:flex-wrap');
  });

  it('the view group stays whole and keeps its place on the row from lg', () => {
    expect(rowBody).toContain("renderFleetViewControls('hidden lg:flex shrink-0");
  });

  it('the selection bar is a full-width line of its own, after the filters and the view group', () => {
    const bar = rowBody.slice(rowBody.indexOf('selectedVehicleIds.size > 0 && ('));
    const open = bar.slice(bar.indexOf('<div className='), bar.indexOf('>', bar.indexOf('<div className=')));
    expect(open).toContain('sm:basis-full');
    expect(rowBody.indexOf('selectedVehicleIds.size > 0 && (')).toBeGreaterThan(rowBody.indexOf('renderFleetViewControls('));
  });
});
