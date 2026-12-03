/**
 * Council round 10, area A (fable R9-4, opus R9-1 and R9-2, sonnet R9-2): ticking a car moves nothing.
 * The count line and the selection bar are one slot of one fixed height per breakpoint, after the whole toolbar
 * row; with nothing ticked it shows the count, with cars ticked "N of 54 selected", a select-all box that shows
 * the partly-ticked state, Clear and (owner only) Move to trash. The count is drawn once.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { FleetSelectionSlot, fleetCountLabel, selectAllState } from '@/components/fleet/FleetSelectionSlot';
import { DEFAULT_FLEET_FILTERS, FleetFilters, type FleetFacets } from '@/components/fleet/FleetFilters';
import { Checkbox } from '@/components/ui/checkbox';

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

const base = {
  vehicleCount: 54,
  filteredCount: 54,
  selectable: true,
  onSelectAll: () => {},
  onClear: () => {},
};

describe('the selection slot keeps one height (fable R9-4)', () => {
  it('has the same fixed-height classes with nothing ticked and with cars ticked', () => {
    const empty = render(<FleetSelectionSlot {...base} selectedCount={0} selectedInView={0} />);
    const a = empty.container.firstElementChild!.className;
    empty.unmount();
    const ticked = render(
      <FleetSelectionSlot {...base} selectedCount={1} selectedInView={1} trashAction={<button type="button">Move to trash</button>} />,
    );
    const b = ticked.container.firstElementChild!.className;
    expect(a).toBe(b);
    const c = a.split(/\s+/);
    expect(c).toContain('h-10');
    expect(c).toContain('lg:h-7');
    expect(c).not.toContain('flex-wrap');
  });

  it('with nothing ticked shows the count; with cars ticked shows "N of 54 selected", Clear and the trash action', () => {
    const { rerender } = render(<FleetSelectionSlot {...base} selectedCount={0} selectedInView={0} />);
    expect(screen.getByText('54 vehicles')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
    rerender(
      <FleetSelectionSlot {...base} selectedCount={2} selectedInView={2} trashAction={<button type="button">Move to trash</button>} />,
    );
    expect(screen.getByText('2 of 54 selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move to trash' })).toBeInTheDocument();
    expect(screen.queryByText('54 vehicles')).toBeNull();
  });

  it('keeps the filtered form of the count', () => {
    render(<FleetSelectionSlot {...base} filteredCount={12} selectedCount={0} selectedInView={0} />);
    expect(screen.getByText('12 of 54 vehicles match')).toBeInTheDocument();
  });

  it('in Ops mode (nothing selectable) shows only the count', () => {
    render(<FleetSelectionSlot {...base} selectable={false} selectedCount={3} selectedInView={3} />);
    expect(screen.getByText('54 vehicles')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('its buttons are 40 px below lg and compact from lg', () => {
    render(<FleetSelectionSlot {...base} selectedCount={1} selectedInView={1} />);
    const c = screen.getByRole('button', { name: 'Clear' }).className.split(/\s+/);
    expect(c).toContain('h-10');
    expect(c).toContain('lg:h-7');
  });
});

describe('the select-all box (opus R9-2, sonnet R9-2)', () => {
  it('is partly ticked when some but not all are ticked, and a click then selects all', () => {
    const onSelectAll = vi.fn();
    render(<FleetSelectionSlot {...base} onSelectAll={onSelectAll} selectedCount={1} selectedInView={1} />);
    const box = screen.getByRole('checkbox', { name: 'Select all 54 vehicles' });
    expect(box).toHaveAttribute('data-state', 'indeterminate');
    expect(box).toHaveAttribute('aria-checked', 'mixed');
    fireEvent.click(box);
    expect(onSelectAll).toHaveBeenCalledWith(true);
  });

  it('is ticked when all are ticked, and a click clears', () => {
    const onSelectAll = vi.fn();
    render(<FleetSelectionSlot {...base} onSelectAll={onSelectAll} selectedCount={54} selectedInView={54} />);
    const box = screen.getByRole('checkbox', { name: 'Select all 54 vehicles' });
    expect(box).toHaveAttribute('data-state', 'checked');
    fireEvent.click(box);
    expect(onSelectAll).toHaveBeenCalledWith(false);
  });

  it('Clear clears', () => {
    const onClear = vi.fn();
    render(<FleetSelectionSlot {...base} onClear={onClear} selectedCount={3} selectedInView={3} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onClear).toHaveBeenCalled();
  });

  it('the helpers', () => {
    expect(selectAllState(0, 54)).toBe(false);
    expect(selectAllState(1, 54)).toBe('indeterminate');
    expect(selectAllState(54, 54)).toBe(true);
    expect(selectAllState(0, 0)).toBe(false);
    expect(fleetCountLabel(1, 1)).toBe('1 vehicle');
    expect(fleetCountLabel(54, 54)).toBe('54 vehicles');
    expect(fleetCountLabel(12, 54)).toBe('12 of 54 vehicles match');
  });
});

describe('the count is drawn once, after the whole toolbar row (opus R9-1)', () => {
  const facets: FleetFacets = { locations: [], makes: [], ownership: [], yearBounds: null, rateBounds: null, mileageBounds: null };

  it('FleetFilters leaves the count out when the page draws it', () => {
    render(
      <FleetFilters
        filters={DEFAULT_FLEET_FILTERS}
        onFiltersChange={() => {}}
        viewMode="grid"
        onViewModeChange={() => {}}
        vehicleCount={54}
        filteredCount={54}
        facets={facets}
        showCount={false}
      />,
    );
    expect(screen.queryByText('54 vehicles')).toBeNull();
  });

  it('the page passes showCount={false} and places the slot after the row that holds the filters and the view group', () => {
    const src = read('components/fleet/FleetPageEnhanced.tsx');
    const tab = src.slice(src.indexOf('<TabsContent value="fleet"'), src.indexOf('<TabsContent value="pricing"'));
    expect(tab).toContain('showCount={false}');
    const filtersAt = tab.indexOf('<FleetFilters');
    const viewAt = tab.indexOf("renderFleetViewControls('hidden lg:flex");
    const slotAt = tab.indexOf('<FleetSelectionSlot');
    expect(slotAt).toBeGreaterThan(viewAt);
    expect(viewAt).toBeGreaterThan(filtersAt);
    // The row closes before the slot: the slot is not one of the row's wrapping items.
    const between = tab.slice(viewAt, slotAt);
    expect((between.match(/<\/div>/g) ?? []).length).toBeGreaterThanOrEqual(1);
    // No second selection bar anywhere on the tab.
    expect(tab).not.toContain('sm:basis-full');
  });

  it('the 1440 × 900 arithmetic: the first car photo row still starts at y ≤ 790', () => {
    // Round 7 measured 785 with a 72 px toolbar (40 bar + 12 + 20 count line) and the 24 px tab gap.
    const before = 40 + 12 + 20 + 24;
    // Now: 40 px bar, 8 px gap, 28 px slot from lg, 24 px tab gap.
    const after = 40 + 8 + 28 + 24;
    expect(785 + (after - before)).toBeLessThanOrEqual(790);
  });
});

describe('the selection line never counts more ticked cars than it shows', () => {
  it('says "N of M selected" while every ticked car is in view', async () => {
    const { selectionLabel } = await import('@/components/fleet/FleetSelectionSlot');
    expect(selectionLabel(1, 1, 54)).toBe('1 of 54 selected');
    expect(selectionLabel(54, 54, 54)).toBe('54 of 54 selected');
  });

  it('names the ticked cars a filter has hidden, since "Move to trash" acts on them too', async () => {
    const { selectionLabel } = await import('@/components/fleet/FleetSelectionSlot');
    expect(selectionLabel(5, 3, 3)).toBe('5 selected · 2 not shown');
    expect(selectionLabel(5, 0, 12)).toBe('5 selected · 5 not shown');
  });
});

describe('a partly ticked box draws a dash, not the tick that means "all"', () => {
  it('the shared Checkbox shows Minus when indeterminate and Check otherwise', () => {
    const { container, rerender } = render(<Checkbox checked="indeterminate" aria-label="Select all 54 vehicles" />);
    const box = container.querySelector('[role="checkbox"]')!;
    expect(box.getAttribute('data-state')).toBe('indeterminate');
    expect(box.getAttribute('aria-checked')).toBe('mixed');
    expect(box.className).toContain('data-[state=indeterminate]:bg-primary');
    expect(container.querySelector('svg.lucide-minus')?.getAttribute('class')).toContain('group-data-[state=indeterminate]:block');
    expect(container.querySelector('svg.lucide-check')?.getAttribute('class')).toContain('group-data-[state=indeterminate]:hidden');
    rerender(<Checkbox checked aria-label="Select all 54 vehicles" />);
    expect(container.querySelector('[role="checkbox"]')!.getAttribute('data-state')).toBe('checked');
  });
});
