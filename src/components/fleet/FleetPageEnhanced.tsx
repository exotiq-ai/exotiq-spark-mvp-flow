import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useMotorIQ } from '@/hooks/useMotorIQ';
import { useAuth } from '@/contexts/AuthContext';
import { useFleetPricingAccess } from '@/hooks/useFleetPricingAccess';
import { FleetPricingTab } from '@/components/fleet/FleetPricingTab';
import { AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useIsMobile } from '@/hooks/use-mobile';
import { useModuleNavigation } from '@/hooks/useModuleNavigation';

import { useLocationFilteredFleet } from '@/hooks/useLocationFilteredFleet';
import { useFleetTasks, type VehicleTask } from '@/hooks/useFleetTasks';
import { useWorkOrders } from '@/hooks/useWorkOrders';
import { useVehicleBlockedDates } from '@/hooks/useVehicleBlockedDates';
import { BlockDatesDialog } from '@/components/fleet/BlockDatesDialog';
import { blockReasonLabel } from '@/lib/blockedDates';
import { vehicleTaskSummary } from '@/lib/fleetCardStatus';
import { getActiveOutOfServiceWorkOrder } from '@/lib/conflictDetection';
import { useVehicleOpsStatus, OpsStatus } from '@/hooks/useVehicleOpsStatus';
import { useVehiclePhotos } from '@/hooks/useVehiclePhotos';
import { useTeam } from '@/contexts/TeamContext';
import { supabase } from '@/integrations/supabase/client';
import { FleetVehicleCard } from './FleetVehicleCard';
import { TrashVehicleDialog } from './TrashVehicleDialog';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';
import { PermissionGuard } from '@/components/common/PermissionGuard';
import { trashVehiclesInBatch, batchTrashSummary } from '@/lib/fleetBatchTrash';
import { describeError } from '@/lib/describeError';
import { FleetListingBanner } from './FleetListingBanner';
import { LISTING_BANNER_HIDDEN_KEY } from '@/lib/fleetListingBanner';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { renterStorefrontUrl } from '@/lib/renterApp';
import { useMarketplaceReadiness, useMarketplaceFeeStatus } from '@/hooks/useMarketplaceReadiness';
import { FleetFilters, FleetFiltersState, ViewMode, FleetFacets, DEFAULT_FLEET_FILTERS } from './FleetFilters';
import { FleetSelectionSlot } from './FleetSelectionSlot';
import { TaskQueue } from './TaskQueue';
import { TaskDetailSheet } from './TaskDetailSheet';
import { MaintenanceHub } from './MaintenanceHub';
import { CreateVehicleTaskDialog } from '@/components/dialogs/CreateVehicleTaskDialog';
import { QuickPriceEditorDialog } from '@/components/dialogs/QuickPriceEditorDialog';
import { VehicleImageDialog } from '@/components/dialogs/VehicleImageDialog';
import { AddVehicleDialog } from '@/components/dialogs/AddVehicleDialog';
import { EditVehicleDialog } from '@/components/dialogs/EditVehicleDialog';
import { ImportWizard } from '@/components/import/ImportWizard';
import { BulkUploadModal } from '@/components/photos/BulkUploadModal';
import { EmptyState } from '@/components/common/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ModuleTabs, TabsContent } from '@/components/common/ModuleTabs';
import { ModuleHeader } from '@/components/dashboard/ModuleHeader';
import { ShowMoreRow } from '@/components/dashboard/ShowMoreRow';
import { SHOW_MORE_STEP, showMoreSlice } from '@/lib/showMore';
import type { Tables } from '@/integrations/supabase/types';
import { PhotoHubTab } from '@/components/photos/PhotoHubTab';
import { InspectionsTab } from '@/components/dashboard/InspectionsTab';
import {
  Car,
  Smartphone,
  Monitor,
  RefreshCw,
  ExternalLink,
  Store,
  Camera,
  Plus,
  Upload,
  Trash2,
  Wrench,
  ClipboardCheck,
  Tag,
  MoreHorizontal,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSearchParams } from 'react-router-dom';
import { toast as sonnerToast } from 'sonner';
import { format } from 'date-fns';

type Vehicle = Tables<'vehicles'>;
type Booking = Tables<'bookings'>;

interface TeamMember {
  id: string;
  user_id: string;
  role: string;
  profile?: {
    full_name: string | null;
    email: string;
    avatar_url: string | null;
  };
}

export const FleetPageEnhanced = () => {
  const { user } = useAuth();
  const { goToBookingDetails } = useModuleNavigation();
  const isMobile = useIsMobile();

  const fleet = useLocationFilteredFleet();
  // The hook hands vehicles back loosely typed; they are typed once here for the whole page.
  const vehicles: Vehicle[] = fleet.vehicles;
  const bookings: Booking[] = fleet.bookings;
  const { loading, applyPriceOptimization, updateVehicle, refreshData, createVehicle, archiveVehicle, trashVehicle } = fleet;
  const { tasks, myTasks, unassignedTasks, createTask, updateTaskStatus, claimTask } = useFleetTasks();
  const { activeOrders: activeWorkOrders } = useWorkOrders();
  const { blocks: blockedDates, refresh: refreshBlockedDates } = useVehicleBlockedDates();
  const { updateOpsStatus } = useVehicleOpsStatus();
  const { snapshot: motoriq } = useMotorIQ();
  const rateSuggestionIds = useMemo(
    () => new Set((motoriq?.recommendations ?? []).filter((r) => r.action !== 'hold').map((r) => r.vehicleId)),
    [motoriq],
  );
  const { photoCountByVehicle } = useVehiclePhotos({ realtime: false });
  const { currentTeam } = useTeam();
  const { data: readiness, refetch: refetchReadiness } = useMarketplaceReadiness(currentTeam?.id);
  const { data: marketplaceFeeRow } = useMarketplaceFeeStatus(currentTeam?.id);
  // Per team: how many ready cars were waiting when the booking-site summary was hidden.
  const [listingBannerHidden, setListingBannerHidden] = useLocalStorage<Record<string, number>>(LISTING_BANNER_HIDDEN_KEY, {});
  const bookingSiteLive = marketplaceFeeRow?.marketplace_visible === true;
  const listingBannerHiddenAt = currentTeam?.id ? listingBannerHidden[currentTeam.id] : undefined;
  const marketplaceLive = marketplaceFeeRow?.marketplace_visible === true;

  /** Plain-English reason a car can't be published yet, keyed by vehicle id. */
  const listingBlockerMap = useMemo(() => {
    const map: Record<string, string> = {};
    (readiness?.vehicles || []).forEach((v) => {
      if (v.ready) return;
      const c = v.checks || {};
      const reason = c.hero_photo_set === false
        ? 'Needs a photo'
        : c.rate_set === false
          ? 'Needs a daily rate'
          : c.location_set === false
            ? 'Needs a pickup location'
            : c.status_available === false
              ? 'Not available right now'
              : 'Not ready to publish';
      map[v.id] = reason;
    });
    return map;
  }, [readiness]);

  const handleSetListing = useCallback(async (vehicle: { id: string; name: string }, next: 'listed' | 'hidden') => {
    const ok = await updateVehicle(vehicle.id, {
      marketplace_visible: next === 'listed',
      marketplace_unlisted: false,
      marketplace_visibility_set_by_tenant: new Date().toISOString(),
    });
    if (ok) {
      sonnerToast.success(
        next === 'listed'
          ? `${vehicle.name} is now on your booking site`
          : `${vehicle.name} is hidden from your booking site`,
      );
      refetchReadiness();
    }
  }, [updateVehicle, refetchReadiness]);

  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);

  // Selection state for batch operations
  const [selectedVehicleIds, setSelectedVehicleIds] = useState<Set<string>>(new Set());
  const [isDeleting, setIsDeleting] = useState(false);
  const [showBatchTrashConfirm, setShowBatchTrashConfirm] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<{ id: string; name: string } | null>(null);
  const [trashTarget, setTrashTarget] = useState<{ id: string; name: string } | null>(null);

  // Undo-toast delete refs
  const deleteTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const deletedVehicleRef = useRef<Vehicle | null>(null);

  // Fetch team members
  useEffect(() => {
    const fetchTeamMembers = async () => {
      if (!currentTeam?.id) return;
      
      const { data } = await supabase
        .from('team_members')
        .select(`
          id,
          user_id,
          role,
          profiles:user_id (
            full_name,
            email,
            avatar_url
          )
        `)
        .eq('team_id', currentTeam.id)
        .eq('is_active', true);
      
      if (data) {
        setTeamMembers(data.map(m => ({
          id: m.id,
          user_id: m.user_id,
          role: m.role,
          profile: (m.profiles ?? undefined) as TeamMember['profile'],
        })));
      }
    };
    
    fetchTeamMembers();
  }, [currentTeam?.id]);

  // Deep-link routing
  const [searchParams, setSearchParams] = useSearchParams();

  // Tab state
  const [activeTab, setActiveTab] = useState('fleet');
  const { canEditCars: canSeePricing } = useFleetPricingAccess();
  const [selectedTask, setSelectedTask] = useState<VehicleTask | null>(null);

  // Deep-link from notifications/attention tab
  useEffect(() => {
    const tab = searchParams.get('tab');
    const taskId = searchParams.get('taskId');
    
    if (tab === 'maintenance') setActiveTab('maintenance');
    if (tab === 'inspections') setActiveTab('inspections');
    if (tab === 'photos') setActiveTab('photos');
    if (tab === 'pricing') setActiveTab('pricing');
    if (taskId && tasks.length > 0) {
      const task = tasks.find(t => t.id === taskId);
      if (task) setSelectedTask(task);
    }
  }, [searchParams, tasks]);

  // Deep-link: auto-open add vehicle dialog from action param
  useEffect(() => {
    const action = searchParams.get('action');
    if (action === 'add-vehicle') {
      setShowAddVehicle(true);
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('action');
      setSearchParams(newParams, { replace: true });
    }
  }, [searchParams]);

  // Deep-link: auto-open vehicle details from ?vehicle=<id> (legacy: ?vehicleId=<id>)
  useEffect(() => {
    const vehicleId = searchParams.get('vehicle') || searchParams.get('vehicleId');
    if (!vehicleId || !vehicles?.length) return;
    const v = vehicles.find((x) => x.id === vehicleId);
    if (v) {
      setDetailsVehicle(v);
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('vehicle');
      newParams.delete('vehicleId');
      setSearchParams(newParams, { replace: true });
    }
  }, [searchParams, vehicles]);

  // Listen for work order creation from other modules (e.g., CheckInOutDialog)
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail) {
        sessionStorage.setItem('wo-prefill', JSON.stringify(detail));
        setActiveTab('maintenance');
      }
    };
    window.addEventListener('create-work-order', handler);
    return () => window.removeEventListener('create-work-order', handler);
  }, []);

  // View state
  const [isOpsMode, setIsOpsMode] = useState(isMobile);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [filters, setFilters] = useState<FleetFiltersState>(DEFAULT_FLEET_FILTERS);

  // Dialog state
  const [priceEditVehicle, setPriceEditVehicle] = useState<Vehicle | null>(null);
  const [taskVehicle, setTaskVehicle] = useState<Vehicle | null>(null);
  const [detailsVehicle, setDetailsVehicle] = useState<Vehicle | null>(null);
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [showImportWizard, setShowImportWizard] = useState(false);
  const [photoUploadVehicle, setPhotoUploadVehicle] = useState<{ id: string; name: string } | null>(null);
  const [editVehicle, setEditVehicle] = useState<Vehicle | null>(null);
  const [blockDatesVehicle, setBlockDatesVehicle] = useState<Vehicle | null>(null);

  // Facets derived from the underlying vehicle set
  const facets = useMemo<FleetFacets>(() => {
    const locations = new Set<string>();
    const makes = new Set<string>();
    const ownership = new Set<string>();
    let minYear = Infinity, maxYear = -Infinity;
    let minRate = Infinity, maxRate = -Infinity;
    let minMiles = Infinity, maxMiles = -Infinity;

    vehicles.forEach((v) => {
      if (v.location) locations.add(v.location);
      if (v.make) makes.add(v.make);
      if (v.ownership_type) ownership.add(v.ownership_type);
      if (typeof v.year === 'number') {
        if (v.year < minYear) minYear = v.year;
        if (v.year > maxYear) maxYear = v.year;
      }
      const rate = Number(v.current_rate) || 0;
      if (rate < minRate) minRate = rate;
      if (rate > maxRate) maxRate = rate;
      const miles = Number(v.mileage) || 0;
      if (miles < minMiles) minMiles = miles;
      if (miles > maxMiles) maxMiles = miles;
    });

    const round = (n: number, step: number, up = false) =>
      up ? Math.ceil(n / step) * step : Math.floor(n / step) * step;

    return {
      locations: Array.from(locations).sort(),
      makes: Array.from(makes).sort(),
      ownership: Array.from(ownership).sort(),
      yearBounds: isFinite(minYear) ? [minYear, maxYear] : null,
      rateBounds: isFinite(minRate)
        ? [round(minRate, 50), Math.max(round(maxRate, 50, true), round(minRate, 50) + 50)]
        : null,
      mileageBounds: isFinite(minMiles)
        ? [round(minMiles, 1000), Math.max(round(maxMiles, 1000, true), round(minMiles, 1000) + 1000)]
        : null,
    };
  }, [vehicles]);

  // Filter and sort vehicles
  const filteredVehicles = useMemo(() => {
    let result = [...vehicles];

    if (filters.hideRetired) {
      result = result.filter(v => v.status !== 'retired');
    }

    if (filters.search) {
      const search = filters.search.toLowerCase();
      result = result.filter(v =>
        v.name.toLowerCase().includes(search) ||
        v.make?.toLowerCase().includes(search) ||
        v.model?.toLowerCase().includes(search) ||
        v.license_plate?.toLowerCase().includes(search)
      );
    }

    if (filters.bookingStatus.length > 0) {
      result = result.filter(v => filters.bookingStatus.includes(v.status || 'available'));
    }

    if (filters.opsStatus.length > 0) {
      result = result.filter(v => filters.opsStatus.includes((v.ops_status || 'not_set') as OpsStatus));
    }

    if (filters.locations.length > 0) {
      result = result.filter(v => v.location && filters.locations.includes(v.location));
    }

    if (filters.makes.length > 0) {
      result = result.filter(v => v.make && filters.makes.includes(v.make));
    }

    if (filters.ownership.length > 0) {
      result = result.filter((v) =>
        v.ownership_type && filters.ownership.includes(v.ownership_type)
      );
    }

    if (filters.yearRange) {
      const [lo, hi] = filters.yearRange;
      result = result.filter((v) =>
        typeof v.year === 'number' && v.year >= lo && v.year <= hi
      );
    }

    if (filters.rateRange) {
      const [lo, hi] = filters.rateRange;
      result = result.filter((v) => {
        const r = Number(v.current_rate) || 0;
        return r >= lo && r <= hi;
      });
    }

    if (filters.mileageRange) {
      const [lo, hi] = filters.mileageRange;
      result = result.filter((v) => {
        const m = Number(v.mileage) || 0;
        return m >= lo && m <= hi;
      });
    }

    if (filters.hasPhotos) {
      result = result.filter((v) => !!v.image_url);
    }

    if (filters.needsAttention) {
      const flagged = new Set(['pending_inspection', 'dirty', 'damage_reported']);
      result = result.filter((v) => !!v.ops_status && flagged.has(v.ops_status));
    }

    result.sort((a, b) => {
      let comparison = 0;
      switch (filters.sortBy) {
        case 'name':
          comparison = a.name.localeCompare(b.name);
          break;
        case 'rate':
          comparison = (a.current_rate || 0) - (b.current_rate || 0);
          break;
        case 'status':
          comparison = (a.status || '').localeCompare(b.status || '');
          break;
        case 'updated':
          comparison = new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime();
          break;
      }
      return filters.sortDesc ? -comparison : comparison;
    });

    return result;
  }, [vehicles, filters]);

  // Only a step of cars is mounted (24, then "Show 24 more"); a new search, filter or sort starts
  // again from the first step. A selected car stays mounted so a batch action never acts on a
  // car that is out of sight.
  const [visibleCount, setVisibleCount] = useState(SHOW_MORE_STEP);
  useEffect(() => {
    setVisibleCount(SHOW_MORE_STEP);
  }, [filters]);
  const pagedVehicles = useMemo(
    () => showMoreSlice(filteredVehicles, visibleCount, { keep: (v) => selectedVehicleIds.has(v.id) }),
    [filteredVehicles, visibleCount, selectedVehicleIds],
  );

  // Create vehicle map for task queue
  const vehicleMap = useMemo(() => {
    return vehicles.reduce((acc, v) => {
      acc[v.id] = { name: v.name };
      return acc;
    }, {} as Record<string, { name: string }>);
  }, [vehicles]);

  // Date-aware rental state. "Current" means the car is physically out right
  // now; anything starting later is upcoming, never "active".
  const startOfDay = (d: Date | string) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  };

  const bookingsByVehicle = useMemo(() => {
    const today = startOfDay(new Date()).getTime();
    const map: Record<string, { current?: Booking; upcoming?: Booking }> = {};

    const relevant = bookings.filter((b) =>
      b.status !== 'cancelled' && b.status !== 'declined' && !b.is_historical
    );

    for (const b of relevant) {
      if (!b.vehicle_id || !b.start_date) continue;
      const start = startOfDay(b.start_date).getTime();
      const end = b.end_date ? startOfDay(b.end_date).getTime() : start;
      const entry = map[b.vehicle_id] || (map[b.vehicle_id] = {});

      const isOut = start <= today && end >= today && (b.status === 'active' || b.status === 'confirmed');
      const isOverdue = end < today && b.status === 'active';

      if (isOut || isOverdue) {
        const existing = entry.current;
        if (!existing || startOfDay(existing.start_date).getTime() > start) entry.current = b;
      } else if (start > today) {
        const existing = entry.upcoming;
        if (!existing || startOfDay(existing.start_date).getTime() > start) entry.upcoming = b;
      }
    }
    return map;
  }, [bookings]);

  const getActiveBooking = (vehicleId: string) => bookingsByVehicle[vehicleId]?.current;

  const getNextBooking = (vehicleId: string) => bookingsByVehicle[vehicleId]?.upcoming;


  // Open tasks per car, and whether one is overdue or urgent (the only case the count is red).
  const taskSummaryMap = useMemo(() => vehicleTaskSummary(tasks), [tasks]);

  const outOfServiceMap = useMemo(() => {
    const map: Record<string, string | null> = {};
    (vehicles || []).forEach((v) => {
      const wo = getActiveOutOfServiceWorkOrder(v.id, activeWorkOrders);
      if (wo) map[v.id] = wo.expected_return_at;
    });
    return map;
  }, [vehicles, activeWorkOrders]);

  // Manual date blocks currently in effect (Turo, personal use, transport, …)
  const currentBlockMap = useMemo(() => {
    const now = Date.now();
    const map: Record<string, { end: string; reason: string | null }> = {};
    (blockedDates || []).forEach((b) => {
      const start = new Date(b.start_date).getTime();
      const end = new Date(b.end_date).getTime();
      if (start <= now && end >= now) map[b.vehicle_id] = { end: b.end_date, reason: b.reason };
    });
    return map;
  }, [blockedDates]);

  /** The card hands back the few fields it draws; the dialogs get the full row. */
  const vehicleRow = (v: { id: string }): Vehicle | null => vehicles.find((x) => x.id === v.id) ?? null;

  const handleStatusChange = async (vehicle: { id: string }, newStatus: OpsStatus) => {
    await updateOpsStatus(vehicle.id, newStatus);
  };

  const handleCompleteTask = async (taskId: string) => {
    await updateTaskStatus(taskId, 'completed');
  };

  // Selection handlers
  const handleSelectVehicle = (vehicleId: string, selected: boolean) => {
    setSelectedVehicleIds(prev => {
      const next = new Set(prev);
      if (selected) {
        next.add(vehicleId);
      } else {
        next.delete(vehicleId);
      }
      return next;
    });
  };

  // Ticked cars among the ones in view: what the select-all box reflects (a filter may hide ticked cars).
  const selectedInView = filteredVehicles.reduce((n, v) => n + (selectedVehicleIds.has(v.id) ? 1 : 0), 0);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedVehicleIds(new Set(filteredVehicles.map(v => v.id)));
    } else {
      setSelectedVehicleIds(new Set());
    }
  };

  // Archive (Manager+): hides from active fleet, reversible from Settings → Archived.
  // Asks in the app's own dialog (below) instead of the browser's confirm box.
  const handleArchiveVehicle = useCallback((vehicle: { id: string; name: string }) => {
    setArchiveTarget({ id: vehicle.id, name: vehicle.name });
  }, []);

  // Delete (Owner only): sends to Trash for 30 days, then permanently removed.
  // The type-the-name check lives in TrashVehicleDialog.
  const handleDeleteVehicle = useCallback((vehicle: { id: string; name: string }) => {
    setTrashTarget({ id: vehicle.id, name: vehicle.name });
  }, []);

  const confirmTrashVehicle = useCallback(async (vehicle: { id: string; name: string }) => {
    const result = await trashVehicle(vehicle.id);
    if (!result.ok) {
      sonnerToast.error(describeError(result.error, "Couldn't delete vehicle"));
      return;
    }
    setTrashTarget(null);
    const purgeDate = new Date();
    purgeDate.setDate(purgeDate.getDate() + 30);
    sonnerToast.success(`Moved to Trash. Removed for good on ${format(purgeDate, 'MMM d, yyyy')}.`);
  }, [trashVehicle]);

  // Batch: the same Trash call as the single-car menu, one car at a time, after a confirmation that
  // states the count. Cars that could not be moved stay on screen and stay selected.
  const handleBatchTrash = async () => {
    const ids = Array.from(selectedVehicleIds);
    if (ids.length === 0) return;
    setIsDeleting(true);
    try {
      const result = await trashVehiclesInBatch(ids, trashVehicle);
      setSelectedVehicleIds(new Set(result.failed.map((f) => f.id)));
      const summary = batchTrashSummary(result);
      if (result.failed.length === 0) {
        sonnerToast.success(summary, { description: 'Restore from Settings → Trash within 30 days.' });
      } else {
        const firstReason = result.failed.find((f) => f.error)?.error;
        sonnerToast.error(summary, { description: firstReason ? describeError(firstReason) : undefined });
      }
    } finally {
      setIsDeleting(false);
    }
  };

  // Prepare vehicles for PhotoHubTab
  const vehiclesForPhotos = useMemo(() => {
    return vehicles.map(v => ({
      id: v.id,
      name: v.name,
      make: v.make,
      model: v.model,
      year: v.year,
      color: v.color,
    }));
  }, [vehicles]);

  // Module tabs configuration
  const moduleTabs = [
    // Whole words at every width: the bar scrolls sideways on a phone instead of abbreviating
    // ("Maint.", "Insp.") to fit five equal columns.
    { id: 'fleet', label: 'Fleet', icon: Car },
    // Pricing sits next to the cars it prices; only people who can edit car prices see it.
    ...(canSeePricing ? [{ id: 'pricing', label: 'Pricing', icon: Tag }] : []),
    { id: 'maintenance', label: 'Maintenance', icon: Wrench },
    { id: 'inspections', label: 'Inspections', icon: ClipboardCheck },
    { id: 'photos', label: 'Photos', icon: Camera },
  ];

  // The Fleet tab's own controls: the view switch, and Import and Refresh, which act on the vehicle list.
  // Below lg they are the tab's first row (in the header they wrapped onto extra lines on a phone and
  // moved the tab bar down on this tab only). From lg they share the search-and-filters row, so the
  // first row of cars is on a desktop's first screen. Drawn in one place at a time, never twice on screen.
  const renderFleetViewControls = (className?: string) => (
    <div className={cn('flex items-center justify-between gap-2', className)}>
      {/* Two labelled options, 40 px on touch widths; a 3 px frame around 32 px options from lg. */}
      <div className="inline-flex items-center gap-1 rounded-lg bg-muted/50 lg:border lg:p-[3px]" role="group" aria-label="Fleet view">
        <button
          type="button"
          aria-pressed={!isOpsMode}
          onClick={() => setIsOpsMode(false)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-3 h-10 lg:h-8 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            !isOpsMode ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Monitor className="h-4 w-4" />
          Admin view
        </button>
        <button
          type="button"
          aria-pressed={isOpsMode}
          onClick={() => setIsOpsMode(true)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-3 h-10 lg:h-8 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            isOpsMode ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Smartphone className="h-4 w-4" />
          Ops mode
        </button>
      </div>
      <div className="flex items-center gap-2">
        {/* Desk jobs: buttons from md; on a phone they wait in one menu. */}
        <Button variant="outline" className="hidden md:inline-flex" onClick={() => setShowImportWizard(true)}>
          <Upload className="h-4 w-4 mr-2" />
          Import
        </Button>
        <Button variant="outline" size="icon" className="hidden md:inline-flex" onClick={() => refreshData()} aria-label="Refresh fleet">
          <RefreshCw className="h-4 w-4" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" className="h-10 w-10 md:hidden" aria-label="More fleet actions">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48 bg-popover">
            <DropdownMenuItem className="min-h-10" onClick={() => setShowImportWizard(true)}>
              <Upload className="h-4 w-4 mr-2" />
              Import vehicles
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-10" onClick={() => refreshData()}>
              <RefreshCw className="h-4 w-4 mr-2" />
              Refresh
            </DropdownMenuItem>
            {bookingSiteLive && (
              <DropdownMenuItem
                className="min-h-10"
                onClick={() => window.open(renterStorefrontUrl(marketplaceFeeRow?.slug ?? null), '_blank')}
              >
                <ExternalLink className="h-4 w-4 mr-2" />
                View booking site
              </DropdownMenuItem>
            )}
            {bookingSiteLive && !isOpsMode && listingBannerHiddenAt !== undefined && (
              <DropdownMenuItem
                className="min-h-10"
                onClick={() =>
                  setListingBannerHidden((prev) => {
                    const next = { ...prev };
                    if (currentTeam?.id) delete next[currentTeam.id];
                    return next;
                  })
                }
              >
                <Store className="h-4 w-4 mr-2" />
                Show booking site summary
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* The shared page header: the sidebar name as the title and Add vehicle, the same on every tab, so
          the tab bar sits at one height on all five (the Fleet tab's own controls are below the bar).
          No subtitle; the header and the tab bar are drawn at once, also while the cars load. */}
      <ModuleHeader title="Fleet">
        {/* Add vehicle is the filled primary only on the Fleet tab; the other tabs have their own
            primary action (New work order, Bulk upload, Save). */}
        <Button variant={activeTab === 'fleet' ? 'default' : 'outline'} onClick={() => setShowAddVehicle(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Add vehicle
        </Button>
      </ModuleHeader>

      {/* Module Tabs */}
      <ModuleTabs
        tabs={moduleTabs}
        variant="scroll"
        ariaLabel="Fleet sections"
        defaultValue="fleet"
        value={activeTab}
        onValueChange={setActiveTab}
      >
        {/* Fleet Tab Content */}
        {/* A column with gaps (not space-y) so the row that is hidden from lg leaves no gap above the next one.
            The flex display applies only while the tab is open; a closed tab keeps its hidden attribute. */}
        <TabsContent value="fleet" className="mt-0 data-[state=active]:flex flex-col gap-6">
          {/* Below lg the view switch, Import and Refresh are the tab's first row; from lg they sit on the
              search-and-filters row further down. */}
          {renderFleetViewControls('lg:hidden')}

          {loading ? (
            // Cards in the shape that replaces them: a photo on top, the name and price below.
            <div aria-hidden="true" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[0, 1, 2, 3, 4, 5].map(i => (
                <div key={i} className="overflow-hidden rounded-lg border border-border/50">
                  <Skeleton className="aspect-[16/10] w-full rounded-none" />
                  <div className="space-y-2 p-4">
                    <Skeleton className="h-5 w-40 max-w-full" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
          <>
          {/* The booking-site notice is an admin matter; ops mode is the lot view and opens on the cars. */}
          {!isOpsMode && (
            <FleetListingBanner
              onPublished={() => refreshData?.()}
              hiddenAtPublishable={listingBannerHiddenAt}
              onHide={(publishable) => {
                if (currentTeam?.id) setListingBannerHidden((prev) => ({ ...prev, [currentTeam.id]: publishable }));
              }}
            />
          )}

          {/* Ops mode: my tasks */}
          {isOpsMode && myTasks.length > 0 && (
            <TaskQueue
              tasks={myTasks}
              vehicleMap={vehicleMap}
              onCompleteTask={handleCompleteTask}
              onClaimTask={claimTask}
              onViewTask={(task) => setSelectedTask(task)}
              title="My tasks"
              emptyMessage="No tasks assigned to you"
              compact
              // Ops mode is a lot worker's to-do list: open until they fold it.
              collapsible
              storageKey="exotiq.fleet.myTasks.open"
              defaultOpen
            />
          )}

          {/* Admin view: tasks nobody has claimed come before the cars, as "My tasks" does in Ops mode;
              below a 54-car grid the manager who assigns them never reached them. */}
          {!isOpsMode && unassignedTasks.length > 0 && (
            <TaskQueue
              tasks={unassignedTasks}
              vehicleMap={vehicleMap}
              onCompleteTask={handleCompleteTask}
              onClaimTask={claimTask}
              onViewTask={(task) => setSelectedTask(task)}
              showClaimButton
              title="Unassigned tasks"
              emptyMessage="All tasks are assigned"
              // Folded to one line with the count (and any urgent) until opened, so the cars are in view first.
              collapsible
              storageKey="exotiq.fleet.unassignedTasks.open"
              defaultOpen={false}
            />
          )}

          {/* The toolbar row wraps as whole units: from lg the filters keep one line and the view group sits beside
              them when both fit (about 1000 px of page), otherwise on the next line. After the whole row comes one
              slot of one fixed height: the count, or with cars ticked the selection bar, so ticking a car moves nothing. */}
          <div className="flex flex-col gap-2">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-4">
            <FleetFilters
              filters={filters}
              onFiltersChange={setFilters}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              vehicleCount={vehicles.length}
              filteredCount={filteredVehicles.length}
              facets={facets}
              isOpsMode={isOpsMode}
              showCount={false}
            />

            {/* From lg the view switch, Import and Refresh share this row, level with the search field. */}
            {renderFleetViewControls('hidden lg:flex shrink-0 self-start')}
          </div>

          <FleetSelectionSlot
            vehicleCount={vehicles.length}
            filteredCount={filteredVehicles.length}
            selectedCount={selectedVehicleIds.size}
            selectedInView={selectedInView}
            selectable={!isOpsMode}
            onSelectAll={handleSelectAll}
            onClear={() => setSelectedVehicleIds(new Set())}
            trashAction={
              // Owner only, like "Delete vehicle…" on a single car, and it asks first.
              <PermissionGuard role="owner">
                <Button
                  variant="destructive"
                  size="sm"
                  className="h-10 lg:h-7 shrink-0"
                  onClick={() => setShowBatchTrashConfirm(true)}
                  disabled={isDeleting}
                >
                  <Trash2 className="h-4 w-4 sm:mr-2" aria-hidden="true" />
                  {/* Icon only on a phone, so the line fits 375 px; the name stays for assistive tech. */}
                  <span className="sr-only sm:not-sr-only">Move to trash</span>
                </Button>
              </PermissionGuard>
            }
          />
          </div>

          {/* Vehicle Grid/List */}
          {filteredVehicles.length === 0 ? (
            <EmptyState
              icon={Car}
              title="No vehicles found"
              description={filters.search ? "Try adjusting your search or filters" : "Add your first vehicle to get started"}
              action={!filters.search ? {
                label: "Add vehicle",
                onClick: () => setShowAddVehicle(true)
              } : undefined}
            />
          ) : (
            <>
            <div className={cn(
              isOpsMode
                ? 'grid grid-cols-1 gap-4'
                : viewMode === 'grid'
                  ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'
                  : 'flex flex-col divide-y border rounded-lg overflow-hidden bg-card'
            )}>
              <AnimatePresence mode="popLayout">
                {pagedVehicles.shown.map((vehicle) => (
                  <FleetVehicleCard
                    key={vehicle.id}
                    vehicle={vehicle}
                    hasRateSuggestion={rateSuggestionIds.has(vehicle.id)}
                    activeBooking={getActiveBooking(vehicle.id)}
                    nextBooking={getNextBooking(vehicle.id)}
                    taskCount={taskSummaryMap[vehicle.id]?.count ?? 0}
                    taskNeedsAttention={taskSummaryMap[vehicle.id]?.needsAttention ?? false}
                    photoCount={photoCountByVehicle[vehicle.id]}
                    outOfServiceUntil={outOfServiceMap[vehicle.id] ?? null}
                    blockedUntil={currentBlockMap[vehicle.id]?.end ?? null}
                    blockedReasonLabel={
                      currentBlockMap[vehicle.id] ? blockReasonLabel(currentBlockMap[vehicle.id].reason) : null
                    }
                    onBlockDates={(v) => setBlockDatesVehicle(vehicleRow(v))}
                    onEditPrice={(v) => setPriceEditVehicle(vehicleRow(v))}
                    onEdit={(v) => setEditVehicle(vehicleRow(v))}
                    onCreateTask={(v) => setTaskVehicle(vehicleRow(v))}
                    onViewDetails={(v) => setDetailsVehicle(vehicleRow(v))}
                    onStatusChange={handleStatusChange}
                    onDelete={handleDeleteVehicle}
                    marketplaceLive={marketplaceLive}
                    listingBlocker={listingBlockerMap[vehicle.id] ?? null}
                    onSetListing={handleSetListing}
                    isOpsMode={isOpsMode}
                    viewMode={viewMode}
                    isSelected={selectedVehicleIds.has(vehicle.id)}
                    onSelectChange={!isOpsMode ? handleSelectVehicle : undefined}
                  />
                ))}
              </AnimatePresence>
            </div>
            <ShowMoreRow
              nextStep={pagedVehicles.nextStep}
              shown={pagedVehicles.shown.length}
              total={filteredVehicles.length}
              noun="vehicles"
              onShowMore={() => setVisibleCount((c) => c + SHOW_MORE_STEP)}
            />
            </>
          )}

          </>
          )}
        </TabsContent>

        {/* Pricing Tab Content */}
        {canSeePricing && (
          <TabsContent value="pricing" className="mt-0">
            <FleetPricingTab />
          </TabsContent>
        )}

        {/* Maintenance Tab Content */}
        <TabsContent value="maintenance" className="mt-0">
          <MaintenanceHub />
        </TabsContent>

        {/* Inspections Tab Content */}
        <TabsContent value="inspections" className="mt-0">
          <InspectionsTab vehicles={vehicles} />
        </TabsContent>

        {/* Photos Tab Content */}
        <TabsContent value="photos" className="mt-0">
          <PhotoHubTab vehicles={vehiclesForPhotos} loading={loading} />
        </TabsContent>
      </ModuleTabs>

      {/* Dialogs */}
      <QuickPriceEditorDialog
        open={!!priceEditVehicle}
        onOpenChange={(open) => !open && setPriceEditVehicle(null)}
        vehicle={priceEditVehicle}
        onApplyRate={applyPriceOptimization}
      />

      <CreateVehicleTaskDialog
        open={!!taskVehicle}
        onOpenChange={(open) => !open && setTaskVehicle(null)}
        vehicle={taskVehicle}
        teamMembers={teamMembers}
        onCreateTask={createTask}
      />

      {/* Add Vehicle Dialog */}
      <AddVehicleDialog
        open={showAddVehicle}
        onOpenChange={setShowAddVehicle}
        onSubmit={createVehicle}
        onAddPhotos={(vehicleId, vehicleName) => {
          setShowAddVehicle(false);
          setPhotoUploadVehicle({ id: vehicleId, name: vehicleName });
        }}
      />

      {/* Bulk Upload Modal for newly added vehicle */}
      <BulkUploadModal
        open={!!photoUploadVehicle}
        onOpenChange={(open) => !open && setPhotoUploadVehicle(null)}
        vehicles={photoUploadVehicle ? [{ id: photoUploadVehicle.id, name: photoUploadVehicle.name }] : []}
        preSelectedVehicleId={photoUploadVehicle?.id}
      />

      {/* Import Wizard Dialog */}
      <Dialog open={showImportWizard} onOpenChange={setShowImportWizard}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>Import fleet data</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto">
            <ImportWizard 
              onClose={() => setShowImportWizard(false)}
              onComplete={() => {
                setShowImportWizard(false);
                refreshData();
              }}
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* Task Detail Sheet */}
      <TaskDetailSheet
        task={selectedTask}
        open={!!selectedTask}
        onOpenChange={(open) => !open && setSelectedTask(null)}
        vehicleMap={vehicleMap}
        onStatusChange={updateTaskStatus}
        onClaim={claimTask}
        onConvertToWorkOrder={(task) => {
          setSelectedTask(null);
          window.dispatchEvent(new CustomEvent('create-work-order', {
            detail: {
              vehicle_id: task.vehicle_id,
              title: task.title,
              notes: task.notes || '',
              priority: task.priority,
              source: 'task',
              source_id: task.id,
              issue_type: task.task_type === 'repair' ? 'mechanical' : task.task_type === 'maintenance' ? 'general' : 'general',
            }
          }));
        }}
      />

      <VehicleImageDialog
        open={!!detailsVehicle}
        onOpenChange={(open) => !open && setDetailsVehicle(null)}
        vehicleName={detailsVehicle?.name || ''}
        vehicleId={detailsVehicle?.id}
        vehicle={detailsVehicle}
        vehicleDetails={{
          make: detailsVehicle?.make,
          model: detailsVehicle?.model,
          year: detailsVehicle?.year,
          status: detailsVehicle?.status,
          dailyRate: detailsVehicle?.current_rate,
          color: detailsVehicle?.color,
          image_url: detailsVehicle?.image_url,
          license_plate: detailsVehicle?.license_plate,

          vin: detailsVehicle?.vin,
          ops_status: detailsVehicle?.ops_status,
        }}
        onApplyRate={applyPriceOptimization}
        onCreateTask={(v) => { setDetailsVehicle(null); setTaskVehicle(v); }}
        onStatusChange={handleStatusChange}
        outOfService={!!detailsVehicle && detailsVehicle.id in outOfServiceMap}
        onEdit={(v) => { setDetailsVehicle(null); setEditVehicle(v); }}
        vehicleTasks={detailsVehicle ? tasks.filter(t => t.vehicle_id === detailsVehicle.id) : []}
        onCompleteTask={handleCompleteTask}
        onClaimTask={claimTask}
        onViewTask={(task) => { setDetailsVehicle(null); setSelectedTask(task); }}
        currentUserId={user?.id}
        activeBooking={detailsVehicle ? getActiveBooking(detailsVehicle.id) : undefined}
        nextBooking={detailsVehicle ? getNextBooking(detailsVehicle.id) : undefined}
        onOpenBooking={(bookingId) => { setDetailsVehicle(null); goToBookingDetails(bookingId); }}

      />

      <ConfirmationDialog
        open={showBatchTrashConfirm}
        onOpenChange={setShowBatchTrashConfirm}
        title={`Move ${selectedVehicleIds.size} ${selectedVehicleIds.size === 1 ? 'vehicle' : 'vehicles'} to Trash?`}
        description="They stay in Trash for 30 days, then are permanently removed. You can restore them before then from Settings → Trash. A vehicle with bookings that block deletion is left where it is."
        confirmText="Move to trash"
        cancelText="Keep vehicles"
        variant="destructive"
        onConfirm={() => {
          setShowBatchTrashConfirm(false);
          void handleBatchTrash();
        }}
      />

      <ConfirmationDialog
        open={!!archiveTarget}
        onOpenChange={(open) => { if (!open) setArchiveTarget(null); }}
        title={`Archive ${archiveTarget?.name ?? 'vehicle'}?`}
        description="This hides it from your Fleet, calendar, and booking pickers. All history stays intact. You can restore it anytime from Settings → Archived. Archived vehicles aren't billed."
        confirmText="Archive"
        cancelText="Cancel"
        onConfirm={() => {
          const target = archiveTarget;
          setArchiveTarget(null);
          if (target) void archiveVehicle(target.id);
        }}
      />

      <TrashVehicleDialog
        vehicle={trashTarget}
        onOpenChange={(open) => { if (!open) setTrashTarget(null); }}
        onConfirm={confirmTrashVehicle}
      />

      {/* Edit Vehicle Dialog */}
      <BlockDatesDialog
        open={!!blockDatesVehicle}
        onOpenChange={(open) => !open && setBlockDatesVehicle(null)}
        vehicle={blockDatesVehicle}
        onChanged={refreshBlockedDates}
      />

      <EditVehicleDialog
        open={!!editVehicle}
        onOpenChange={(open) => !open && setEditVehicle(null)}
        vehicle={editVehicle}
        onSave={updateVehicle}
      />
    </div>
  );
};

export default FleetPageEnhanced;
