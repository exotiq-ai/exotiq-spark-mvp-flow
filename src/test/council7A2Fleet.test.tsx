/**
 * Council round 7, area A2 (Fleet): the task list grows with the page and pages with "Show N more"
 * instead of a 400 px scroll box that cut its own edge (fable/opus/sonnet R6-1, fable R6-2), urgent rows
 * carry the pill only (opus R6-2), and the Fleet header is the same on every tab so the tab bar does not
 * jump on a phone (fable R6-4).
 */
import React from 'react';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { TaskQueue, TASK_QUEUE_STEP } from '@/components/fleet/TaskQueue';
import type { VehicleTask } from '@/hooks/useFleetTasks';

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

const task = (i: number, priority: VehicleTask['priority'] = 'normal'): VehicleTask => ({
  id: `t${i}`,
  vehicle_id: 'v1',
  team_id: null,
  location_id: null,
  assigned_to: null,
  created_by: 'u1',
  task_type: 'wash',
  priority,
  status: 'pending',
  title: `Task ${i}`,
  notes: null,
  due_at: null,
  completed_at: null,
  completed_by: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
});

const nine = [task(1), task(2), task(3, 'urgent'), task(4, 'low'), task(5), task(6), task(7, 'urgent'), task(8), task(9)];

const renderQueue = (tasks: VehicleTask[]) =>
  render(
    <TaskQueue
      tasks={tasks}
      vehicleMap={{ v1: { name: 'Test coupe' } }}
      onCompleteTask={() => {}}
      onClaimTask={() => {}}
      onViewTask={() => {}}
      showClaimButton
      title="Unassigned tasks"
    />,
  );

const rows = () => screen.getAllByRole('button', { name: /^Open task:/ });

describe('task list paging (R6-1, R6-2)', () => {
  it('shows five, urgent first, then "Show 4 more", and lists the rest on a press', () => {
    expect(TASK_QUEUE_STEP).toBe(5);
    renderQueue(nine);
    expect(rows()).toHaveLength(5);
    expect(rows()[0]).toHaveAccessibleName(/Task 3/);
    expect(rows()[1]).toHaveAccessibleName(/Task 7/);
    expect(screen.getByText('Showing 5 of 9')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show 4 more tasks' }));
    expect(rows()).toHaveLength(9);
    // Low priority comes last.
    expect(rows()[8]).toHaveAccessibleName(/Task 4/);
    expect(screen.queryByRole('button', { name: /more tasks/ })).toBeNull();
  });

  it('draws no "Show more" for a short list', () => {
    renderQueue([task(1), task(2)]);
    expect(rows()).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /more tasks/ })).toBeNull();
  });

  it('has no inner scroll box or height cap at any width', () => {
    const { container } = renderQueue(nine);
    expect(container.querySelector('[data-radix-scroll-area-viewport]')).toBeNull();
    expect(container.innerHTML).not.toMatch(/max-h-\[/);
    const src = read('components/fleet/TaskQueue.tsx');
    expect(src).not.toContain('ScrollArea');
  });

  it('marks an urgent row with the pill only, no red row wash', () => {
    renderQueue(nine);
    const urgent = rows()[0];
    expect(within(urgent).getByText('Urgent')).toBeInTheDocument();
    expect(urgent.className).not.toMatch(/bg-destructive/);
  });

  it('titles the list with the shared section title and names its count', () => {
    renderQueue(nine);
    const heading = screen.getByRole('heading', { level: 2, name: /Unassigned tasks/ });
    expect(heading.className).toContain('section-title');
    expect(screen.getByLabelText('9 tasks')).toBeInTheDocument();
  });
});

describe('Fleet header is the same on every tab (fable R6-4)', () => {
  const src = read('components/fleet/FleetPageEnhanced.tsx');
  const header = src.slice(src.indexOf('<ModuleHeader title="Fleet"'), src.indexOf('</ModuleHeader>'));
  const fleetTab = src.slice(src.indexOf('<TabsContent value="fleet"'));

  it('keeps tab-only controls out of the header', () => {
    expect(header).toContain('Add vehicle');
    expect(header).not.toContain("activeTab === 'fleet' &&");
    expect(header).not.toContain('aria-label="Fleet view"');
    expect(header).not.toContain('aria-label="More fleet actions"');
    expect(header).not.toContain('Import');
  });

  it('puts the view switch, Import and Refresh at the top of the Fleet tab, below the tab bar', () => {
    for (const marker of ['aria-label="Fleet view"', 'aria-label="Refresh fleet"', 'aria-label="More fleet actions"']) {
      const at = fleetTab.indexOf(marker);
      expect(at, marker).toBeGreaterThan(-1);
      expect(at, marker).toBeLessThan(fleetTab.indexOf('<TaskQueue'));
    }
  });
});
