import React, { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { FleetVehicleCard } from '@/components/fleet/FleetVehicleCard';
import { TrashVehicleDialog } from '@/components/fleet/TrashVehicleDialog';

vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: null }) }));
vi.mock('@/components/common/PermissionGuard', () => ({
  PermissionGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Council round 1, area A2 (fleet card): the card must take a ref (the list animates cards out with
// AnimatePresence popLayout, which measures through it), and every control on the phone card has a name.
const vehicle = {
  id: 'v1',
  name: 'Test Roadster',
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

describe('fleet vehicle card', () => {
  it('forwards its ref to the root element in every layout', () => {
    for (const props of [{ isOpsMode: true }, { viewMode: 'list' as const }, { viewMode: 'grid' as const }]) {
      const ref = createRef<HTMLDivElement>();
      const { unmount } = render(<FleetVehicleCard ref={ref} vehicle={vehicle} {...handlers()} {...props} />);
      expect(ref.current).toBeInstanceOf(HTMLDivElement);
      unmount();
    }
  });

  it('names the phone card controls and words the next status as an action', () => {
    const h = handlers();
    render(<FleetVehicleCard vehicle={vehicle} {...h} isOpsMode />);

    fireEvent.click(screen.getByRole('button', { name: 'Open Test Roadster' }));
    expect(h.onViewDetails).toHaveBeenCalledTimes(1);

    const task = screen.getByRole('button', { name: 'New task for Test Roadster' });
    expect(task).toHaveTextContent('Task');
    fireEvent.click(task);
    expect(h.onCreateTask).toHaveBeenCalledTimes(1);

    // Current status is a badge; the way to change it is a button that starts with a verb.
    expect(screen.getByText('Needs Fuel')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark Clean & Ready' }));
    expect(h.onStatusChange).toHaveBeenCalledWith(vehicle, 'clean_ready');
  });

  it('explains the photo count on the grid card', () => {
    render(<FleetVehicleCard vehicle={vehicle} {...handlers()} viewMode="grid" photoCount={3} />);
    expect(screen.getByLabelText('3 of 11 photos')).toBeInTheDocument();
  });
});

describe('move one vehicle to Trash', () => {
  it('only confirms once the name is typed exactly', async () => {
    const onConfirm = vi.fn(async () => {});
    render(<TrashVehicleDialog vehicle={{ id: 'v1', name: 'Test Roadster' }} onOpenChange={() => {}} onConfirm={onConfirm} />);

    const confirm = screen.getByRole('button', { name: /move to trash/i });
    expect(confirm).toBeDisabled();

    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Test Road' } });
    expect(confirm).toBeDisabled();

    fireEvent.change(input, { target: { value: ' Test Roadster ' } });
    expect(confirm).toBeEnabled();
    await act(async () => {
      fireEvent.click(confirm);
    });
    expect(onConfirm).toHaveBeenCalledWith({ id: 'v1', name: 'Test Roadster' });
  });
});
