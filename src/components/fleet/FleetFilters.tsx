import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';

import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Search,
  Filter,
  X,
  LayoutGrid,
  List,
  ArrowUpDown,
  Check,
} from 'lucide-react';
import { cn, formatCurrencyCompact } from '@/lib/utils';
import { OpsStatus, OPS_STATUS_CONFIG } from '@/hooks/useVehicleOpsStatus';
import { fleetCountLabel } from './FleetSelectionSlot';

export type ViewMode = 'grid' | 'list';
export type SortOption = 'name' | 'rate' | 'status' | 'updated';

export interface FleetFiltersState {
  search: string;
  bookingStatus: string[];
  opsStatus: OpsStatus[];
  locations: string[];
  makes: string[];
  ownership: string[];
  yearRange: [number, number] | null;
  rateRange: [number, number] | null;
  mileageRange: [number, number] | null;
  hasPhotos: boolean;
  needsAttention: boolean;
  sortBy: SortOption;
  sortDesc: boolean;
  hideRetired: boolean;
}

export interface FleetFacets {
  locations: string[];
  makes: string[];
  ownership: string[];
  yearBounds: [number, number] | null;
  rateBounds: [number, number] | null;
  mileageBounds: [number, number] | null;
}

export const DEFAULT_FLEET_FILTERS: FleetFiltersState = {
  search: '',
  bookingStatus: [],
  opsStatus: [],
  locations: [],
  makes: [],
  ownership: [],
  yearRange: null,
  rateRange: null,
  mileageRange: null,
  hasPhotos: false,
  needsAttention: false,
  sortBy: 'name',
  sortDesc: false,
  hideRetired: true,
};

interface FleetFiltersProps {
  filters: FleetFiltersState;
  onFiltersChange: (filters: FleetFiltersState) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  vehicleCount: number;
  filteredCount: number;
  facets: FleetFacets;
  isOpsMode?: boolean;
  /** False where the page draws the count itself, after its whole toolbar (Fleet's selection slot). */
  showCount?: boolean;
}

const BOOKING_STATUS_OPTIONS = [
  { value: 'available', label: 'Available' },
  { value: 'booked', label: 'Booked' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'retired', label: 'Retired' },
];

const OWNERSHIP_LABELS: Record<string, string> = {
  owned: 'Owned',
  partnered: 'Partner',
  consignment: 'Consignment',
};

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'rate', label: 'Daily rate' },
  { value: 'status', label: 'Status' },
  { value: 'updated', label: 'Last updated' },
];

const formatMoney = (n: number) => formatCurrencyCompact(n);

const formatMiles = (n: number) =>
  n >= 1000 ? `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k mi` : `${n} mi`;

const arraysEqual = <T,>(a: readonly T[], b: readonly T[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

const rangeEqual = (
  a: [number, number] | null,
  b: [number, number] | null
) => {
  if (!a || !b) return a === b;
  return a[0] === b[0] && a[1] === b[1];
};

interface SectionHeaderProps {
  title: string;
  /** The section's wrapper is a group labelled by this title (role="group" aria-labelledby={id}). */
  id: string;
  activeCount?: number;
  onClear?: () => void;
}
const SectionHeader = ({ title, id, activeCount = 0, onClear }: SectionHeaderProps) => (
  <div className="flex items-center justify-between">
    <div className="flex items-center gap-2">
      <span id={id} className="text-xs font-semibold leading-none text-muted-foreground">
        {title}
      </span>
      {activeCount > 0 && (
        <Badge variant="neutral" className="h-5 px-1.5 text-xs">
          {activeCount}
        </Badge>
      )}
    </div>
    {activeCount > 0 && onClear && (
      <Button
        variant="ghost"
        size="sm"
        className="h-10 lg:h-6 text-xs text-muted-foreground hover:text-foreground"
        aria-label={`Clear ${title}`}
        onClick={onClear}
      >
        Clear
      </Button>
    )}
  </div>
);

interface ChipProps {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}
const Chip = ({ active, onClick, children, className }: ChipProps) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={cn(
      'inline-flex items-center gap-1.5 rounded-full border px-3 min-h-[40px] lg:min-h-0 lg:py-1.5 text-xs font-medium transition-all',
      active
        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
        : 'border-border bg-background hover:bg-muted hover:border-muted-foreground/30',
      className
    )}
  >
    {active && <Check className="h-3 w-3" />}
    {children}
  </button>
);

export const FleetFilters = ({
  filters,
  onFiltersChange,
  viewMode,
  onViewModeChange,
  vehicleCount,
  filteredCount,
  facets,
  isOpsMode = false,
  showCount = true,
}: FleetFiltersProps) => {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const sectionId = useId();
  const filterBodyRef = useRef<HTMLDivElement>(null);

  // The nested Make/Location command lists auto-scroll their first item into
  // view on mount, which drags the panel body down. Snap back to the top so
  // the panel always opens at "Quick filters".
  useEffect(() => {
    if (!filtersOpen) return;
    const id = requestAnimationFrame(() => {
      if (filterBodyRef.current) filterBodyRef.current.scrollTop = 0;
    });
    return () => cancelAnimationFrame(id);
  }, [filtersOpen]);
  const [makeSearch, setMakeSearch] = useState('');

  const activeFilterCount =
    filters.bookingStatus.length +
    filters.opsStatus.length +
    filters.locations.length +
    filters.makes.length +
    filters.ownership.length +
    (filters.yearRange ? 1 : 0) +
    (filters.rateRange ? 1 : 0) +
    (filters.mileageRange ? 1 : 0) +
    (filters.hasPhotos ? 1 : 0) +
    (filters.needsAttention ? 1 : 0) +
    (filters.search ? 1 : 0) +
    (!filters.hideRetired ? 1 : 0);

  const updateFilter = <K extends keyof FleetFiltersState>(
    key: K,
    value: FleetFiltersState[K]
  ) => {
    onFiltersChange({ ...filters, [key]: value });
  };

  // The filters that hold a list of chosen values.
  type ArrayFilterKey = 'bookingStatus' | 'opsStatus' | 'locations' | 'makes' | 'ownership';
  const toggleArrayValue = <K extends ArrayFilterKey>(
    key: K,
    value: FleetFiltersState[K][number]
  ) => {
    const current: readonly FleetFiltersState[K][number][] = filters[key];
    const updated = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    onFiltersChange({ ...filters, [key]: updated });
  };

  const clearFilters = () => {
    onFiltersChange({
      ...DEFAULT_FLEET_FILTERS,
      sortBy: filters.sortBy,
      sortDesc: filters.sortDesc,
    });
  };

  const filteredMakes = useMemo(() => {
    const q = makeSearch.trim().toLowerCase();
    if (!q) return facets.makes;
    return facets.makes.filter((m) => m.toLowerCase().includes(q));
  }, [facets.makes, makeSearch]);

  return (
    // From lg the filters grow from a one-line floor (search 200 + Filters with a count ~125 + sort 140 +
    // grid/list 74 + gaps 24 ≈ 563 px), so on Fleet's search row the view group wraps to its own line
    // instead of the filters breaking up. Below lg they fill the width as before.
    <div className="space-y-3 w-full lg:w-auto lg:grow lg:basis-[36rem] lg:min-w-[min(100%,36rem)]">
      {/* Main Filter Bar: one line from lg */}
      <div className="flex items-center gap-2 flex-wrap lg:flex-nowrap">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search vehicles..."
            aria-label="Search vehicles"
            value={filters.search}
            onChange={(e) => updateFilter('search', e.target.value)}
            className="pl-9 h-10"
          />
          {filters.search && (
            <Button
              variant="ghost"
              size="icon"
              className="absolute right-0 lg:right-1 top-1/2 -translate-y-1/2 h-10 w-10 lg:h-7 lg:w-7"
              aria-label="Clear search"
              onClick={() => updateFilter('search', '')}
            >
              <X className="h-3 w-3" />
            </Button>
          )}
        </div>

        {/* Filter Popover */}
        <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="default"
              className={cn('h-10', activeFilterCount > 0 && 'border-primary')}
            >
              <Filter className="h-4 w-4 mr-2" />
              Filters
              {activeFilterCount > 0 && (
                <Badge variant="neutral" className="ml-2 h-5 px-1.5 text-xs">
                  {activeFilterCount}
                </Badge>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            className="w-[min(26rem,calc(100vw-2rem))] p-0 flex flex-col z-[60] overflow-hidden"
            style={{
              // Radix reports the space between the trigger and the viewport
              // edge; the vh cap is a fallback for the first paint before the
              // measurement lands.
              maxHeight:
                'min(var(--radix-popover-content-available-height, 80vh), 80vh)',
            }}
            align="start"
            sideOffset={8}
            collisionPadding={16}
            // Keep the panel scrolled to the top on open — autofocusing an
            // inner control scrolls the body down and hides Quick filters.
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            {/* Sticky Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b bg-background sticky top-0">
              <div className="flex items-center gap-2">
                <h4 className="font-semibold text-foreground text-sm">Filters</h4>
                {activeFilterCount > 0 && (
                  <Badge variant="neutral" className="h-5 px-1.5 text-xs">
                    {activeFilterCount} active
                  </Badge>
                )}
              </div>
              {activeFilterCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-10 lg:h-8 text-xs"
                  onClick={clearFilters}
                >
                  Clear all
                </Button>
              )}
            </div>

            {/* Scrollable body */}
            <div ref={filterBodyRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
              <div className="p-4 space-y-5">

                {/* Quick toggles */}
                <div className="space-y-2" role="group" aria-labelledby={`${sectionId}-quick`}>
                  <SectionHeader title="Quick filters" id={`${sectionId}-quick`} />
                  <div className="space-y-2">
                    <label className="flex items-center justify-between rounded-lg border px-3 py-2 cursor-pointer hover:bg-muted/40">
                      <div>
                        <p className="text-sm font-medium">Needs attention</p>
                        <p className="text-xs text-muted-foreground">
                          Pending inspection, dirty, or damage reported
                        </p>
                      </div>
                      <Switch
                        checked={filters.needsAttention}
                        onCheckedChange={(c) => updateFilter('needsAttention', !!c)}
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg border px-3 py-2 cursor-pointer hover:bg-muted/40">
                      <div>
                        <p className="text-sm font-medium">Has photos</p>
                        <p className="text-xs text-muted-foreground">
                          Hide vehicles missing a hero image
                        </p>
                      </div>
                      <Switch
                        checked={filters.hasPhotos}
                        onCheckedChange={(c) => updateFilter('hasPhotos', !!c)}
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg border px-3 py-2 cursor-pointer hover:bg-muted/40">
                      <div>
                        <p className="text-sm font-medium">Show retired</p>
                        <p className="text-xs text-muted-foreground">
                          Include vehicles marked as retired
                        </p>
                      </div>
                      <Switch
                        checked={!filters.hideRetired}
                        onCheckedChange={(c) => updateFilter('hideRetired', !c)}
                      />
                    </label>
                  </div>
                </div>

                <Separator />

                {/* Booking Status */}
                <div className="space-y-2" role="group" aria-labelledby={`${sectionId}-booking`}>
                  <SectionHeader
                    id={`${sectionId}-booking`}
                    title="Booking status"
                    activeCount={filters.bookingStatus.length}
                    onClear={() => updateFilter('bookingStatus', [])}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {BOOKING_STATUS_OPTIONS.map((option) => (
                      <Chip
                        key={option.value}
                        active={filters.bookingStatus.includes(option.value)}
                        onClick={() => toggleArrayValue('bookingStatus', option.value)}
                      >
                        {option.label}
                      </Chip>
                    ))}
                  </div>
                </div>

                <Separator />

                {/* Ops Status */}
                <div className="space-y-2" role="group" aria-labelledby={`${sectionId}-ops`}>
                  <SectionHeader
                    id={`${sectionId}-ops`}
                    title="Ops status"
                    activeCount={filters.opsStatus.length}
                    onClear={() => updateFilter('opsStatus', [])}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(OPS_STATUS_CONFIG) as OpsStatus[]).map((status) => {
                      const config = OPS_STATUS_CONFIG[status];
                      const active = filters.opsStatus.includes(status);
                      return (
                        <Chip
                          key={status}
                          active={active}
                          onClick={() => toggleArrayValue('opsStatus', status)}
                        >
                          {config.label}
                        </Chip>
                      );
                    })}
                  </div>
                </div>

                {/* Location */}
                {facets.locations.length > 0 && (
                  <>
                    <Separator />
                    <div className="space-y-2" role="group" aria-labelledby={`${sectionId}-location`}>
                      <SectionHeader
                        id={`${sectionId}-location`}
                        title="Location"
                        activeCount={filters.locations.length}
                        onClear={() => updateFilter('locations', [])}
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {facets.locations.map((loc) => (
                          <Chip
                            key={loc}
                            active={filters.locations.includes(loc)}
                            onClick={() => toggleArrayValue('locations', loc)}
                          >
                            {loc}
                          </Chip>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {/* Make */}
                {facets.makes.length > 0 && (
                  <>
                    <Separator />
                    <div className="space-y-2" role="group" aria-labelledby={`${sectionId}-make`}>
                      <SectionHeader
                        id={`${sectionId}-make`}
                        title="Make"
                        activeCount={filters.makes.length}
                        onClear={() => updateFilter('makes', [])}
                      />
                      {facets.makes.length > 8 ? (
                        <Command className="border rounded-lg">
                          <CommandInput
                            placeholder="Search makes..."
                            value={makeSearch}
                            onValueChange={setMakeSearch}
                            className="h-9"
                          />
                          <CommandList className="max-h-[160px]">
                            <CommandEmpty>No makes found.</CommandEmpty>
                            <CommandGroup>
                              {filteredMakes.map((make) => {
                                const active = filters.makes.includes(make);
                                return (
                                  <CommandItem
                                    key={make}
                                    onSelect={() => toggleArrayValue('makes', make)}
                                    className="flex items-center justify-between cursor-pointer"
                                  >
                                    <span>{make}</span>
                                    {active && <Check className="h-3.5 w-3.5 text-primary" />}
                                  </CommandItem>
                                );
                              })}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {facets.makes.map((make) => (
                            <Chip
                              key={make}
                              active={filters.makes.includes(make)}
                              onClick={() => toggleArrayValue('makes', make)}
                            >
                              {make}
                            </Chip>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/* Year range */}
                {facets.yearBounds && facets.yearBounds[0] !== facets.yearBounds[1] && (
                  <>
                    <Separator />
                    <RangeSection
                      title="Model year"
                      bounds={facets.yearBounds}
                      value={filters.yearRange}
                      step={1}
                      format={(n) => String(n)}
                      onChange={(v) =>
                        updateFilter(
                          'yearRange',
                          rangeEqual(v, facets.yearBounds) ? null : v
                        )
                      }
                      onClear={() => updateFilter('yearRange', null)}
                    />
                  </>
                )}

                {/* Rate range */}
                {facets.rateBounds && facets.rateBounds[0] !== facets.rateBounds[1] && (
                  <>
                    <Separator />
                    <RangeSection
                      title="Daily rate"
                      bounds={facets.rateBounds}
                      value={filters.rateRange}
                      step={50}
                      format={formatMoney}
                      onChange={(v) =>
                        updateFilter(
                          'rateRange',
                          rangeEqual(v, facets.rateBounds) ? null : v
                        )
                      }
                      onClear={() => updateFilter('rateRange', null)}
                    />
                  </>
                )}

                {/* Mileage range */}
                {facets.mileageBounds && facets.mileageBounds[0] !== facets.mileageBounds[1] && (
                  <>
                    <Separator />
                    <RangeSection
                      title="Mileage"
                      bounds={facets.mileageBounds}
                      value={filters.mileageRange}
                      step={1000}
                      format={formatMiles}
                      onChange={(v) =>
                        updateFilter(
                          'mileageRange',
                          rangeEqual(v, facets.mileageBounds) ? null : v
                        )
                      }
                      onClear={() => updateFilter('mileageRange', null)}
                    />
                  </>
                )}

                {/* Ownership */}
                {facets.ownership.length > 1 && (
                  <>
                    <Separator />
                    <div className="space-y-2" role="group" aria-labelledby={`${sectionId}-ownership`}>
                      <SectionHeader
                        id={`${sectionId}-ownership`}
                        title="Ownership"
                        activeCount={filters.ownership.length}
                        onClear={() => updateFilter('ownership', [])}
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {facets.ownership.map((o) => (
                          <Chip
                            key={o}
                            active={filters.ownership.includes(o)}
                            onClick={() => toggleArrayValue('ownership', o)}
                          >
                            {OWNERSHIP_LABELS[o] || o}
                          </Chip>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Sticky footer */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-t bg-background">
              <p className="text-xs text-muted-foreground">
                {filteredCount} of {vehicleCount} vehicles
              </p>
              <div className="flex items-center gap-2">
                {activeFilterCount > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-10 lg:h-8"
                    onClick={clearFilters}
                  >
                    Reset
                  </Button>
                )}
                <Button size="sm" className="h-10 lg:h-8" onClick={() => setFiltersOpen(false)}>
                  Done
                </Button>
              </div>
            </div>
          </PopoverContent>
        </Popover>

        {/* Sort */}
        <Select
          value={filters.sortBy}
          onValueChange={(value) => updateFilter('sortBy', value as SortOption)}
        >
          <SelectTrigger className="w-[140px] h-10" aria-label="Sort vehicles">
            <ArrowUpDown className="h-4 w-4 mr-2" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SORT_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Grid / list switch (admin view, tablet up). Each option is named and says whether it is on. */}
        {!isOpsMode && (
          <div className="hidden md:flex items-center border rounded-lg p-1" role="group" aria-label="Vehicle layout">
            <Button
              variant="ghost"
              size="icon"
              className={cn('h-10 w-10 lg:h-8 lg:w-8', viewMode === 'grid' && 'bg-muted text-foreground')}
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
              onClick={() => onViewModeChange('grid')}
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className={cn('h-10 w-10 lg:h-8 lg:w-8', viewMode === 'list' && 'bg-muted text-foreground')}
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              onClick={() => onViewModeChange('list')}
            >
              <List className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      {/* Count + Active Filter Chips. Without the count and with no chips the line is not drawn. */}
      {(showCount || activeFilterCount > 0) && (
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {/* How many match, not how many are on screen: the list below pages 24 at a time and says so itself. */}
        {showCount && (
          <p className="text-sm text-muted-foreground tabular-nums">{fleetCountLabel(filteredCount, vehicleCount)}</p>
        )}

        {activeFilterCount > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {filters.bookingStatus.map((status) => (
              <ActiveChip
                key={`bs-${status}`}
                label={BOOKING_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status}
                onRemove={() => toggleArrayValue('bookingStatus', status)}
              />
            ))}
            {filters.opsStatus.map((status) => (
              <ActiveChip
                key={`ops-${status}`}
                label={OPS_STATUS_CONFIG[status]?.label || status}
                onRemove={() => toggleArrayValue('opsStatus', status)}
              />
            ))}
            {filters.locations.map((loc) => (
              <ActiveChip
                key={`loc-${loc}`}
                label={loc}
                onRemove={() => toggleArrayValue('locations', loc)}
              />
            ))}
            {filters.makes.map((m) => (
              <ActiveChip
                key={`mk-${m}`}
                label={m}
                onRemove={() => toggleArrayValue('makes', m)}
              />
            ))}
            {filters.ownership.map((o) => (
              <ActiveChip
                key={`own-${o}`}
                label={OWNERSHIP_LABELS[o] || o}
                onRemove={() => toggleArrayValue('ownership', o)}
              />
            ))}
            {filters.yearRange && (
              <ActiveChip
                label={`Year ${filters.yearRange[0]}–${filters.yearRange[1]}`}
                onRemove={() => updateFilter('yearRange', null)}
              />
            )}
            {filters.rateRange && (
              <ActiveChip
                label={`${formatMoney(filters.rateRange[0])}–${formatMoney(filters.rateRange[1])}/day`}
                onRemove={() => updateFilter('rateRange', null)}
              />
            )}
            {filters.mileageRange && (
              <ActiveChip
                label={`${formatMiles(filters.mileageRange[0])}–${formatMiles(filters.mileageRange[1])}`}
                onRemove={() => updateFilter('mileageRange', null)}
              />
            )}
            {filters.needsAttention && (
              <ActiveChip
                label="Needs attention"
                onRemove={() => updateFilter('needsAttention', false)}
              />
            )}
            {filters.hasPhotos && (
              <ActiveChip
                label="Has photos"
                onRemove={() => updateFilter('hasPhotos', false)}
              />
            )}
            {!filters.hideRetired && (
              <ActiveChip
                label="Includes retired"
                onRemove={() => updateFilter('hideRetired', true)}
              />
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
};

interface RangeSectionProps {
  title: string;
  bounds: [number, number];
  value: [number, number] | null;
  step: number;
  format: (n: number) => string;
  onChange: (v: [number, number]) => void;
  onClear: () => void;
}
const RangeSection = ({
  title,
  bounds,
  value,
  step,
  format,
  onChange,
  onClear,
}: RangeSectionProps) => {
  const id = useId();
  const current = value ?? bounds;
  const active = value !== null;
  return (
    <div className="space-y-3" role="group" aria-labelledby={id}>
      <SectionHeader
        id={id}
        title={title}
        activeCount={active ? 1 : 0}
        onClear={onClear}
      />
      <div className="px-1">
        <Slider
          min={bounds[0]}
          max={bounds[1]}
          step={step}
          value={current}
          onValueChange={(v) => onChange([v[0], v[1]] as [number, number])}
          className="my-2"
        />
        <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums mt-1">
          <span>{format(current[0])}</span>
          <span>{format(current[1])}</span>
        </div>
      </div>
    </div>
  );
};

const ActiveChip = ({
  label,
  onRemove,
}: {
  label: string;
  onRemove: () => void;
}) => (
  <Badge
    variant="neutral"
    className="pl-2 pr-1 gap-1 font-normal"
  >
    {label}
    {/* The visible cross stays small; the hit area around it is 40 px on touch widths. */}
    <Button
      variant="ghost"
      size="icon"
      className="relative h-4 w-4 ml-0.5 hover:bg-transparent before:absolute before:-inset-3 before:content-[''] lg:before:hidden"
      aria-label={`Remove filter: ${label}`}
      onClick={onRemove}
    >
      <X className="h-3 w-3" />
    </Button>
  </Badge>
);
