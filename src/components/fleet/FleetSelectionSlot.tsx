import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';

/** How many cars match: "54 vehicles", or "12 of 54 vehicles match" while filters narrow the list. */
export const fleetCountLabel = (filteredCount: number, vehicleCount: number) =>
  filteredCount === vehicleCount
    ? `${vehicleCount} ${vehicleCount === 1 ? 'vehicle' : 'vehicles'}`
    : `${filteredCount} of ${vehicleCount} vehicles match`;

/** The select-all box: ticked when every car in view is, partly ticked when some are, empty when none are. */
export const selectAllState = (selectedInView: number, total: number): boolean | 'indeterminate' => {
  if (total > 0 && selectedInView >= total) return true;
  return selectedInView > 0 ? 'indeterminate' : false;
};

/**
 * What is ticked: "3 of 54 selected", or, when a filter has since hidden some ticked cars,
 * "5 selected · 2 not shown" ("Move to trash" acts on every ticked car, so the line must count them all).
 */
export const selectionLabel = (selectedCount: number, selectedInView: number, filteredCount: number) => {
  const hidden = Math.max(selectedCount - selectedInView, 0);
  return hidden > 0
    ? `${selectedCount} selected · ${hidden} not shown`
    : `${selectedCount} of ${filteredCount} selected`;
};

interface FleetSelectionSlotProps {
  vehicleCount: number;
  filteredCount: number;
  /** Everything ticked, including cars a filter has since hidden (what "Move to trash" acts on). */
  selectedCount: number;
  /** Ticked cars among the ones in view (what the select-all box reflects). */
  selectedInView: number;
  /** Admin view; in Ops mode the cars have no boxes and the slot shows only the count. */
  selectable: boolean;
  onSelectAll: (checked: boolean) => void;
  onClear: () => void;
  /** Owner-only "Move to trash", guarded by the page. */
  trashAction?: ReactNode;
}

// One height per breakpoint whatever it shows, so ticking a car never moves the grid below:
// 40 px touch targets below lg, 28 px compact controls from lg.
const SLOT_CLASS = 'flex h-10 lg:h-7 min-w-0 items-center gap-2';

/**
 * The line after Fleet's toolbar: the count of cars, or, with cars ticked, the selection and what to do with it.
 */
export const FleetSelectionSlot = ({
  vehicleCount,
  filteredCount,
  selectedCount,
  selectedInView,
  selectable,
  onSelectAll,
  onClear,
  trashAction,
}: FleetSelectionSlotProps) => {
  if (!selectable || selectedCount === 0) {
    return (
      <div className={SLOT_CLASS}>
        {/* How many match, not how many are on screen: the list below pages 24 at a time and says so itself. */}
        <p className="text-sm text-muted-foreground tabular-nums">{fleetCountLabel(filteredCount, vehicleCount)}</p>
      </div>
    );
  }

  return (
    <div className={SLOT_CLASS}>
      <Checkbox
        checked={selectAllState(selectedInView, filteredCount)}
        onCheckedChange={(checked) => onSelectAll(checked === true)}
        aria-label={`Select all ${filteredCount} ${filteredCount === 1 ? 'vehicle' : 'vehicles'}`}
        className="mx-3 lg:mx-0"
      />
      <span className="min-w-0 truncate text-sm text-muted-foreground tabular-nums">
        {selectionLabel(selectedCount, selectedInView, filteredCount)}
      </span>
      <Button variant="ghost" size="sm" className="h-10 lg:h-7 shrink-0" onClick={onClear}>
        Clear
      </Button>
      {trashAction}
    </div>
  );
};
