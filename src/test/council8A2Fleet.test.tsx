/**
 * Council round 8, area A2 (Fleet): the first screen of the Fleet tab shows cars at 1440 × 900 (fable R6-2:
 * three tasks before "Show N more", and the view switch shares the search row from lg instead of taking a
 * row of its own), the Maintenance chips fit one line at 375 (opus R7-1), a task row is no longer a button
 * holding buttons (fable R7-1), and Photos ends its missing-photos preview with the shared show-more row.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { TaskQueue, TASK_QUEUE_STEP } from '@/components/fleet/TaskQueue';
import { FilterChips } from '@/components/dashboard/settings/FilterChips';
import type { VehicleTask } from '@/hooks/useFleetTasks';

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

const task = (i: number, extra: Partial<VehicleTask> = {}): VehicleTask => ({
  id: `t${i}`,
  vehicle_id: 'v1',
  team_id: null,
  location_id: null,
  assigned_to: null,
  created_by: 'u1',
  task_type: 'wash',
  priority: 'normal',
  status: 'pending',
  title: `Task ${i}`,
  notes: null,
  due_at: null,
  completed_at: null,
  completed_by: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...extra,
});

describe('task list length (fable R6-2)', () => {
  it('lists three tasks before "Show N more"', () => {
    expect(TASK_QUEUE_STEP).toBe(3);
    const tasks = [1, 2, 3, 4, 5, 6, 7].map((i) => task(i));
    render(
      <TaskQueue
        tasks={tasks}
        vehicleMap={{ v1: { name: 'Test coupe' } }}
        onCompleteTask={() => {}}
        onClaimTask={() => {}}
        onViewTask={() => {}}
        title="Unassigned tasks"
      />,
    );
    expect(screen.getAllByRole('button', { name: /^Open task:/ })).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Show 3 more tasks' })).toBeInTheDocument();
    expect(screen.getByText('Showing 3 of 7')).toBeInTheDocument();
  });

  it('says in the comment what the step is for', () => {
    const src = read('components/fleet/TaskQueue.tsx');
    expect(src).not.toContain('five keep the first row of cars');
    expect(src).toMatch(/Three .*first row of cars/s);
  });
});

describe('a task row is a container, not a button holding buttons (fable R7-1)', () => {
  const setup = () => {
    const onViewTask = vi.fn();
    const onClaimTask = vi.fn();
    const onCompleteTask = vi.fn();
    render(
      <TaskQueue
        tasks={[task(1), task(2, { status: 'in_progress', assigned_to: 'u2' })]}
        vehicleMap={{ v1: { name: 'Test coupe' } }}
        onCompleteTask={onCompleteTask}
        onClaimTask={onClaimTask}
        onViewTask={onViewTask}
        showClaimButton
        title="Unassigned tasks"
      />,
    );
    return { onViewTask, onClaimTask, onCompleteTask };
  };

  it('makes the title the row button, a real <button> with no control inside it', () => {
    setup();
    const open = screen.getByRole('button', { name: 'Open task: Task 1, Test coupe' });
    expect(open.tagName).toBe('BUTTON');
    expect(open.querySelector('button')).toBeNull();
    // Its stretched area covers the row, which is the positioned container.
    expect(open.className).toContain('after:absolute');
    expect(open.className).toContain('after:inset-0');
    expect(open.className).toContain('row-title');
    expect(open.closest('.relative')).not.toBeNull();
  });

  it('keeps no role="button" or tabindex on the row itself', () => {
    const { container } = render(
      <TaskQueue
        tasks={[task(1)]}
        vehicleMap={{ v1: { name: 'Test coupe' } }}
        onCompleteTask={() => {}}
        onClaimTask={() => {}}
        onViewTask={() => {}}
        showClaimButton
      />,
    );
    expect(container.querySelector('[role="button"]')).toBeNull();
    expect(container.querySelector('div[tabindex]')).toBeNull();
  });

  it('puts Claim and Done beside the row button, raised above its area, each doing only its own job', () => {
    const { onViewTask, onClaimTask, onCompleteTask } = setup();
    const claim = screen.getByRole('button', { name: /Claim/ });
    const done = screen.getByRole('button', { name: /Done/ });
    for (const action of [claim, done]) {
      expect(action.closest('[aria-label^="Open task:"]')).toBeNull();
      expect(action.closest('.z-10')).not.toBeNull();
    }
    fireEvent.click(claim);
    expect(onClaimTask).toHaveBeenCalledWith('t1');
    fireEvent.click(done);
    expect(onCompleteTask).toHaveBeenCalledWith('t2');
    expect(onViewTask).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Open task: Task 1, Test coupe' }));
    expect(onViewTask).toHaveBeenCalledTimes(1);
  });
});

describe('Fleet first screen from lg (fable R6-2)', () => {
  const src = read('components/fleet/FleetPageEnhanced.tsx');
  const fleetTab = src.slice(src.indexOf('<TabsContent value="fleet"'), src.indexOf('<TabsContent value="pricing"'));
  const filtersRow = fleetTab.slice(fleetTab.indexOf('<FleetFilters'), fleetTab.indexOf('{/* Vehicle Grid/List */}'));

  it('gives the view switch a row of its own only below lg', () => {
    expect(fleetTab).toContain("renderFleetViewControls('lg:hidden')");
  });

  it('puts the view switch, Import and Refresh on the search-and-filters row from lg', () => {
    expect(filtersRow).toContain("renderFleetViewControls('hidden lg:flex");
  });

  it('spaces the tab with gaps, so the row hidden from lg leaves no gap behind', () => {
    const open = fleetTab.slice(0, fleetTab.indexOf('>'));
    expect(open).toContain('gap-6');
    expect(open).toContain('data-[state=active]:flex');
    expect(open).not.toContain('space-y-6');
  });

  it('keeps the header the same on every tab', () => {
    const header = src.slice(src.indexOf('<ModuleHeader title="Fleet"'), src.indexOf('</ModuleHeader>'));
    expect(header).not.toContain('renderFleetViewControls');
    expect(header).not.toContain('aria-label="Fleet view"');
  });
});

describe('Maintenance filter chips fit one line at 375 (opus R7-1)', () => {
  const src = read('components/fleet/MaintenanceHub.tsx');

  it('uses the shared FilterChips with the short label "Done"', () => {
    expect(src).toContain('<FilterChips');
    expect(src).toContain("label: 'Done'");
    expect(src).not.toContain("label: 'Completed'");
    expect(src).not.toContain('className="flex flex-wrap gap-2" role="group"');
  });

  it('names the group and shows a count only when there is one', () => {
    render(
      <FilterChips
        label="Filter work orders"
        options={[
          { value: 'active', label: 'Active', count: 5 },
          { value: 'blocked', label: 'Blocked', count: undefined },
          { value: 'completed', label: 'Done', count: undefined },
          { value: 'all', label: 'All', count: 5 },
        ]}
        value="active"
        onChange={() => {}}
      />,
    );
    const group = screen.getByRole('group', { name: 'Filter work orders' });
    expect(group.querySelectorAll('button')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Active 5' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
  });
});

describe('Photos ends its preview with the shared show-more row (taste)', () => {
  const src = read('components/photos/PhotoHubTab.tsx');

  it('has no "Show all N" text button and uses ShowMoreRow for missing photos', () => {
    expect(src).not.toMatch(/Show all \$\{/);
    expect(src).not.toContain('showAllMissing');
    expect(src).toContain('noun="vehicles missing photos"');
  });
});
