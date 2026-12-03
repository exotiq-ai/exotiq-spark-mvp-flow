import { forwardRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { PermissionGuard } from '@/components/common/PermissionGuard';
import { VehicleThumbnail } from '@/components/common/VehicleThumbnail';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider,
} from '@/components/ui/tooltip';
import { 
  MoreHorizontal, 
  Plus,
  DollarSign, 
  Calendar, 
  
  Pencil,
  ClipboardCheck,
  Droplets,
  Fuel,
  CheckCircle2,
  UserCheck,
  Car,
  LogIn,
  Loader2,
  ChevronRight,
  Camera,
  Trash2,
  Archive,
  Sparkles,
  CircleDashed,
  Ban,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { OpsStatus, OPS_STATUS_CONFIG } from '@/hooks/useVehicleOpsStatus';
import { FLEET_STATUS_TONE, fleetPrimaryStatus, listingException, opsStatusChoices, vehicleSubtitle } from '@/lib/fleetCardStatus';
import { formatDistanceToNow } from 'date-fns';
import { useMoney } from '@/hooks/useMoney';

interface Vehicle {
  id: string;
  name: string;
  make: string;
  model: string;
  year: number;
  status: string;
  ops_status?: string | null;
  /** The 24hr/daily rate. Preserved name for backwards compatibility (48+ references). */
  current_rate: number;
  license_plate?: string | null;
  image_url?: string | null;
  last_ops_update?: string | null;
  rate_3hr?: number | null;
  rate_6hr?: number | null;
  rate_multiday?: number | null;
  marketplace_visible?: boolean | null;
  marketplace_unlisted?: boolean | null;
}

interface Booking {
  id: string;
  vehicle_id: string;
  customer_name: string;
  start_date: string;
  end_date: string;
  status: string | null;
}

interface FleetVehicleCardProps {
  vehicle: Vehicle;
  /** MotorIQ recommends a base-rate change for this car (from the pricing engine, never a stored column) */
  hasRateSuggestion?: boolean;
  activeBooking?: Booking | null;
  nextBooking?: Booking | null;
  taskCount?: number;
  /** One of the car's open tasks is overdue or urgent: the only case the task count is red. */
  taskNeedsAttention?: boolean;
  photoCount?: number;
  outOfServiceUntil?: string | null; // ISO date; presence indicates active OOR work order
  blockedUntil?: string | null;      // ISO date; presence indicates an active manual date block
  blockedReasonLabel?: string | null;
  onEditPrice: (vehicle: Vehicle) => void;
  onCreateTask: (vehicle: Vehicle) => void;
  onViewDetails: (vehicle: Vehicle) => void;
  onStatusChange: (vehicle: Vehicle, newStatus: OpsStatus) => void;
  onEdit?: (vehicle: Vehicle) => void;
  onBlockDates?: (vehicle: Vehicle) => void;
  onArchive?: (vehicle: Vehicle) => void;
  onDelete?: (vehicle: Vehicle) => void;
  /** Whether the workspace itself is live on the public booking site. */
  marketplaceLive?: boolean;
  /** Plain-English reason this car can't be published yet, if any. */
  listingBlocker?: string | null;
  onSetListing?: (vehicle: Vehicle, next: 'listed' | 'hidden') => void;
  isOpsMode?: boolean;
  viewMode?: 'grid' | 'list';
  isSelected?: boolean;
  onSelectChange?: (vehicleId: string, selected: boolean) => void;
  className?: string;
}

const OpsStatusIcon: Record<string, React.ComponentType<{ className?: string }>> = {
  ClipboardCheck,
  Droplets,
  Fuel,
  CheckCircle2,
  UserCheck,
  Car,
  LogIn,
  Loader2,
  CircleDashed,
};

// forwardRef: the fleet list renders these inside <AnimatePresence mode="popLayout">, which needs a ref
// on each direct child to measure it on exit (without one React warned on every Fleet load).
export const FleetVehicleCard = forwardRef<HTMLDivElement, FleetVehicleCardProps>(({
  vehicle,
  hasRateSuggestion = false,
  activeBooking,
  nextBooking,
  taskCount = 0,
  taskNeedsAttention = false,
  photoCount,
  outOfServiceUntil,
  blockedUntil,
  blockedReasonLabel,
  onEditPrice,
  onCreateTask,
  onViewDetails,
  onStatusChange,
  onEdit,
  onBlockDates,
  onArchive,
  onDelete,
  marketplaceLive = false,
  listingBlocker = null,
  onSetListing,
  isOpsMode = false,
  viewMode = 'grid',
  isSelected = false,
  onSelectChange,
  className,
}, ref) => {
  const [isHovered, setIsHovered] = useState(false);
  const { money } = useMoney();
  
  const isRetired = vehicle.status === 'retired';
  const opsStatus = (vehicle.ops_status || 'not_set') as OpsStatus;
  const statusConfig = OPS_STATUS_CONFIG[opsStatus] || OPS_STATUS_CONFIG.not_set;
  const StatusIcon = OpsStatusIcon[statusConfig.icon] || CircleDashed;

  // Derive display status from real DB values
  const isInMaintenance = vehicle.status === 'maintenance';
  const isOutOfService = !!outOfServiceUntil || (isInMaintenance && !isRetired);
  const hasActiveBooking = !!activeBooking;
  const isWithRenter = opsStatus === 'renter_has';

  const oosReturnLabel = outOfServiceUntil
    ? new Date(outOfServiceUntil).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : null;

  // One status per card (src/lib/fleetCardStatus.ts): what stops the car being rented, else the ops
  // status the lot team set, else where it is in its bookings.
  const hasOpsStatus = !isRetired && opsStatus !== 'not_set';
  const primaryStatus = fleetPrimaryStatus({
    isRetired,
    isOutOfService,
    outOfServiceReturnLabel: oosReturnLabel,
    isBlocked: !!blockedUntil,
    blockedReasonLabel,
    ops: hasOpsStatus ? { label: statusConfig.label, tone: statusConfig.tone } : null,
    hasActiveBooking: hasActiveBooking || isWithRenter,
    hasNextBooking: !!nextBooking,
  });
  const primaryTone = FLEET_STATUS_TONE[primaryStatus.tone];
  const primaryIsOps = primaryStatus.source === 'ops';
  // The ops status still matters when something else leads (an out-of-service car that needs fuel):
  // it is then a plain muted note, not a second coloured status.
  const secondaryOpsLabel = hasOpsStatus && !primaryIsOps ? statusConfig.label : null;

  // Booking-site state: named only when it is the exception (hidden, or reachable by link only).
  const isListed = vehicle.marketplace_visible !== false;
  const listingNote = isRetired
    ? null
    : listingException({
        marketplaceLive,
        marketplace_visible: vehicle.marketplace_visible,
        marketplace_unlisted: vehicle.marketplace_unlisted,
      });

  // The line under the name, dropped when it only repeats the name.
  const subtitle = vehicleSubtitle(vehicle.name, vehicle);

  // Publish / hide menu entry, shared by both layouts
  const listingMenuItems = marketplaceLive && onSetListing && !isRetired ? (
    <PermissionGuard minRole="manager">
      {isListed ? (
        <DropdownMenuItem onClick={() => onSetListing(vehicle, 'hidden')}>
          <EyeOff className="h-4 w-4 mr-2" />
          Hide from booking site
        </DropdownMenuItem>
      ) : listingBlocker ? (
        <DropdownMenuItem disabled>
          <Eye className="h-4 w-4 mr-2" />
          Can't publish — {listingBlocker}
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem onClick={() => onSetListing(vehicle, 'listed')}>
          <Eye className="h-4 w-4 mr-2" />
          Publish to booking site
        </DropdownMenuItem>
      )}
    </PermissionGuard>
  ) : null;


  



  // Next booking countdown
  const nextBookingText = nextBooking 
    ? formatDistanceToNow(new Date(nextBooking.start_date), { addSuffix: true })
    : null;

  // Quick status actions for ops mode: only the statuses this car may take now (a car in the shop is
  // never offered "Mark ready for pickup"; a retired car is offered nothing).
  const quickStatusActions = opsStatusChoices(OPS_STATUS_CONFIG[opsStatus]?.nextStates || [], {
    isRetired,
    isOutOfService,
  });

  // The task count is red only when a task is overdue or urgent; a routine wash is a quiet count.
  const taskBadgeVariant = taskNeedsAttention ? 'destructive' : 'neutral';
  // On a photo the 10 % tint vanished on a dark car, so the one badge meant to draw the eye was the
  // hardest to read: over an image both cases get an opaque ground (DESIGN_SYSTEM.md, Badges).
  const photoTaskBadgeVariant = taskNeedsAttention ? 'destructiveOnPhoto' : 'neutral';
  const taskCountLabel = `${taskCount} ${taskCount === 1 ? 'task' : 'tasks'}${taskNeedsAttention ? ', needs attention' : ''}`;

  // Has Rari pricing suggestion
  const hasRariSuggestion = !isRetired && hasRateSuggestion;

  // ============================================================
  // OPS MODE (mobile) — unchanged horizontal layout
  // ============================================================
  if (isOpsMode) {
    return (
      <motion.div
        ref={ref}
        onHoverStart={() => setIsHovered(true)}
        onHoverEnd={() => setIsHovered(false)}
      >
        <Card
          className={cn(
            'overflow-hidden transition-all duration-200 p-4 touch-manipulation',
            isRetired && 'opacity-50 grayscale',
            className
          )}
        >
          <div className="flex gap-3">
            {/* The status is the badge beside the name; the extra status dot that used to hang off this
                wrapper (stretched to the card's height) is gone. */}
            {/* Tapping the picture opens the car, but it is not a second control: the named chevron
                at the end of the row is the one focus stop for "Open {car}". */}
            <div
              className="relative flex-shrink-0 self-start cursor-pointer"
              onClick={() => onViewDetails(vehicle)}
            >
              <VehicleThumbnail
                vehicleName={vehicle.name}
                imageUrl={vehicle.image_url}
                size="md"
                badge={taskCount > 0 ? (
                  <Badge
                    variant={photoTaskBadgeVariant}
                    className={cn(
                      'h-5 min-w-5 px-1 flex items-center justify-center text-xs',
                      !taskNeedsAttention && 'bg-background text-foreground border-border shadow-sm',
                    )}
                    aria-label={taskCountLabel}
                  >
                    {taskCount}
                  </Badge>
                ) : undefined}
              />
            </div>

            <div className="flex-1 min-w-0">
              {/* The whole name, on as many lines as it needs: two lines cut "Aston Martin DBS
                  Superleggera" to "DBS…", and the end of a model name is what tells cars apart. */}
              <p className="font-semibold text-foreground break-words leading-snug">{vehicle.name}</p>
              {subtitle && <p className="text-sm text-muted-foreground truncate">{subtitle}</p>}

              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                <Badge variant="outline" className={cn('text-xs', primaryTone.chip)}>
                  {primaryIsOps && <StatusIcon className="h-3 w-3 mr-1" />}
                  {primaryStatus.label}
                </Badge>
                {secondaryOpsLabel && (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <StatusIcon className="h-3 w-3" aria-hidden="true" />
                    {secondaryOpsLabel}
                  </span>
                )}
                {vehicle.license_plate && (
                  <span className="text-xs text-muted-foreground">{vehicle.license_plate}</span>
                )}
              </div>

              {!isRetired && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {quickStatusActions.slice(0, 2).map((nextStatus) => {
                    const nextConfig = OPS_STATUS_CONFIG[nextStatus];
                    const NextIcon = OpsStatusIcon[nextConfig.icon] || CheckCircle2;
                    return (
                      // A plain outline button with a verb, so "what it is" (the tinted badge above)
                      // and "what I can set it to" no longer look the same.
                      <Button
                        key={nextStatus}
                        variant="outline"
                        size="sm"
                        className="h-10 text-xs touch-manipulation"
                        onClick={() => onStatusChange(vehicle, nextStatus)}
                      >
                        <NextIcon className={cn('h-3.5 w-3.5 mr-1.5', nextConfig.color)} />
                        Mark {nextConfig.label.charAt(0).toLowerCase() + nextConfig.label.slice(1)}
                      </Button>
                    );
                  })}
                  <Button variant="ghost" size="sm" className="h-10 text-xs" onClick={() => onCreateTask(vehicle)} aria-label={`New task for ${vehicle.name}`}>
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Task
                  </Button>
                </div>
              )}
            </div>

            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 self-center flex-shrink-0"
              onClick={() => onViewDetails(vehicle)}
              aria-label={`Open ${vehicle.name}`}
            >
              <ChevronRight className="h-5 w-5 text-muted-foreground" />
            </Button>
          </div>
        </Card>
      </motion.div>
    );
  }

  // ============================================================
  // LIST MODE (desktop row) — dense horizontal layout
  // ============================================================
  if (viewMode === 'list') {
    const photoColor = photoCount === undefined
      ? ''
      : photoCount >= 8
        ? 'text-success-text'
        : photoCount >= 4
          ? 'text-warning-text'
          : 'text-muted-foreground';

    return (
      <motion.div
        ref={ref}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        onHoverStart={() => setIsHovered(true)}
        onHoverEnd={() => setIsHovered(false)}
        className={cn(
          'group relative flex items-center gap-3 px-3 py-2.5 transition-colors',
          !isRetired && 'hover:bg-muted/40 cursor-pointer',
          isSelected && 'bg-primary/5 border-l-2 border-l-primary pl-[10px]',
          isRetired && 'opacity-50 grayscale',
          className
        )}
        onClick={() => onViewDetails(vehicle)}
      >
        {/* Checkbox */}
        {/* The label is the hit area: 40 px on touch widths, compact from lg. */}
        {onSelectChange && (
          <label
            className="flex-shrink-0 flex h-10 w-10 lg:h-6 lg:w-6 items-center justify-center cursor-pointer"
            onClick={(e) => e.stopPropagation()}
          >
            <Checkbox
              checked={isSelected}
              onCheckedChange={(checked) => onSelectChange(vehicle.id, !!checked)}
              aria-label={`Select ${vehicle.name}`}
            />
          </label>
        )}

        {/* Thumbnail */}
        <div className="flex-shrink-0">
          <VehicleThumbnail
            vehicleName={vehicle.name}
            imageUrl={vehicle.image_url}
            size="sm"
            className="!w-20 !h-14 !rounded-md"
          />
        </div>

        {/* Name + sub */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {/* The whole name, on up to two lines: the end of a model name is what tells cars apart. */}
            <p className="row-title text-foreground line-clamp-2 break-words leading-tight">
              {vehicle.name}
            </p>
            <Badge
              variant="outline"
              className={cn('text-xs py-0 px-1.5 h-5 font-medium flex-shrink-0', primaryTone.chip)}
            >
              {primaryIsOps && <StatusIcon className="h-3 w-3 mr-1" />}
              {primaryStatus.label}
            </Badge>
            {!isRetired && taskCount > 0 && (
              <Badge variant={taskBadgeVariant} className="text-xs py-0 px-1.5 h-5 flex-shrink-0" aria-label={taskCountLabel}>
                {taskCount} {taskCount === 1 ? 'task' : 'tasks'}
              </Badge>
            )}
          </div>
          {(subtitle || secondaryOpsLabel || listingNote) && (
            <p className="text-xs text-muted-foreground truncate mt-0.5">
              {[subtitle, secondaryOpsLabel, listingNote].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>

        {/* Meta column (lg+) — only booking context */}
        {!isRetired && (activeBooking || nextBooking) && (
          <div className="hidden lg:flex items-center gap-2 text-xs text-muted-foreground flex-shrink-0 max-w-[240px]">
            {activeBooking ? (
              <span className="inline-flex items-center gap-1 truncate">
                <Car className="h-3 w-3" />
                <span className="truncate">{activeBooking.customer_name}</span>
              </span>
            ) : nextBooking ? (
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <Calendar className="h-3 w-3" />
                Next {nextBookingText}
              </span>
            ) : null}
          </div>
        )}

        {/* Price column */}
        {!isRetired && (
          <div className="flex items-center gap-1 flex-shrink-0">
            <div className="text-right">
              <div className="text-sm font-bold text-foreground leading-tight whitespace-nowrap">
                {money(vehicle.current_rate)}
                <span className="text-xs font-normal text-muted-foreground">/day</span>
              </div>
              {(vehicle.rate_3hr || vehicle.rate_6hr) && (
                <div className="flex gap-1.5 justify-end mt-0.5 whitespace-nowrap">
                  {vehicle.rate_3hr && (
                    <span className="text-xs text-muted-foreground">3h {money(vehicle.rate_3hr)}</span>
                  )}
                  {vehicle.rate_6hr && (
                    <span className="text-xs text-muted-foreground">6h {money(vehicle.rate_6hr)}</span>
                  )}
                </div>
              )}
            </div>
            {hasRariSuggestion && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-10 w-10 lg:h-6 lg:w-6 text-accent-text hover:text-accent-text"
                      aria-label={`MotorIQ suggests a rate change for ${vehicle.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditPrice(vehicle);
                      }}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>MotorIQ suggests a rate change</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
          </div>
        )}

        {/* Actions dropdown */}
        <div className="flex-shrink-0" onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-10 w-10 lg:h-8 lg:w-8" aria-label={`Actions for ${vehicle.name}`}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <PermissionGuard minRole="manager">
                {onEdit && (
                  <DropdownMenuItem onClick={() => onEdit(vehicle)}>
                    <Pencil className="h-4 w-4 mr-2" />
                    Edit vehicle
                  </DropdownMenuItem>
                )}
              </PermissionGuard>
              {!isRetired && (
                <>
                  <DropdownMenuItem onClick={() => onEditPrice(vehicle)}>
                    <DollarSign className="h-4 w-4 mr-2" />
                    Edit pricing
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onCreateTask(vehicle)}>
                    <ClipboardCheck className="h-4 w-4 mr-2" />
                    Create task
                  </DropdownMenuItem>
                  {onBlockDates && (
                    <PermissionGuard minRole="manager">
                      <DropdownMenuItem onClick={() => onBlockDates(vehicle)}>
                        <Ban className="h-4 w-4 mr-2" />
                        Block dates
                      </DropdownMenuItem>
                    </PermissionGuard>
                  )}
                </>
              )}
              {listingMenuItems}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => onViewDetails(vehicle)}>
                View details
              </DropdownMenuItem>
              <PermissionGuard minRole="manager">
                {onArchive && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => onArchive(vehicle)}>
                      <Archive className="h-4 w-4 mr-2" />
                      Archive vehicle
                    </DropdownMenuItem>
                  </>
                )}
              </PermissionGuard>
              <PermissionGuard role="owner">
                {onDelete && (
                  <DropdownMenuItem
                    onClick={() => onDelete(vehicle)}
                    className="text-destructive-text focus:text-destructive-text focus:bg-destructive/10"
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete vehicle…
                  </DropdownMenuItem>
                )}
              </PermissionGuard>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Chevron on hover */}
        <ChevronRight className="h-4 w-4 text-muted-foreground/60 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity -ml-1" />
      </motion.div>
    );
  }

  // ============================================================
  // GRID MODE (desktop) — redesigned vertical card
  // ============================================================
  const opsLabel = secondaryOpsLabel;
  const photoBadgeColor = photoCount === undefined
    ? ''
    : photoCount >= 8
      ? 'text-success-text'
      : photoCount >= 4
        ? 'text-warning-text'
        : 'text-muted-foreground';

  // A card fills its grid cell, so every card in a row ends at the same line.
  return (
    <motion.div
      ref={ref}
      className="h-full"
      onHoverStart={() => setIsHovered(true)}
      onHoverEnd={() => setIsHovered(false)}
    >
      <Card
        className={cn(
          'h-full flex flex-col overflow-hidden transition-all duration-300 group p-0',
          !isRetired && 'hover:border-primary/30',
          isRetired && 'opacity-50 grayscale',
          className
        )}
      >
        {/* Image section */}
        <div
          className="relative w-full shrink-0 aspect-[16/10] bg-muted overflow-hidden cursor-pointer"
          onClick={() => onViewDetails(vehicle)}
        >
          <VehicleThumbnail
            vehicleName={vehicle.name}
            imageUrl={vehicle.image_url}
            size="full"
            className="!rounded-none w-full h-full"
          />

          {/* Subtle gradient for badge legibility */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/30 to-transparent" />

          {/* Top-left: the selection box and the card's one status. right-14 keeps them clear of the
              actions menu. The chip is opaque so it reads on light and dark photos alike; an ops status
              shows its icon, any other status a dot, both in the tone's colour. */}
          <div className="absolute top-2 left-2 lg:top-3 lg:left-3 right-14 flex flex-wrap items-center gap-2">
            {onSelectChange ? (
              // The label is the hit area (40 px on touch widths, compact from lg) and stays transparent;
              // only the 24 px box inside it is painted, so the control is quiet on the photo.
              <label
                className="-m-2 lg:m-0 flex h-10 w-10 lg:h-6 lg:w-6 items-center justify-center cursor-pointer"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-background/90 shadow-sm">
                  <Checkbox
                    checked={isSelected}
                    onCheckedChange={(checked) => onSelectChange(vehicle.id, !!checked)}
                    aria-label={`Select ${vehicle.name}`}
                  />
                </span>
              </label>
            ) : null}
            <Badge
              variant="outline"
              className="text-xs shadow-sm border-border/60 bg-background/95 text-foreground"
            >
              {primaryIsOps ? (
                <StatusIcon className={cn('mr-1.5 h-3 w-3 flex-shrink-0', primaryTone.text)} aria-hidden="true" />
              ) : (
                <span className={cn('mr-1.5 h-2 w-2 rounded-full flex-shrink-0', primaryTone.dot)} aria-hidden="true" />
              )}
              {primaryStatus.label}
            </Badge>
          </div>

          {/* Top-right: actions menu */}
          <div className="absolute top-2 right-2" onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 lg:h-8 lg:w-8 bg-background/90 hover:bg-background shadow-sm"
                  aria-label={`Actions for ${vehicle.name}`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <PermissionGuard minRole="manager">
                  {onEdit && (
                    <DropdownMenuItem onClick={() => onEdit(vehicle)}>
                      <Pencil className="h-4 w-4 mr-2" />
                      Edit vehicle
                    </DropdownMenuItem>
                  )}
                </PermissionGuard>
                {!isRetired && (
                  <>
                    <DropdownMenuItem onClick={() => onEditPrice(vehicle)}>
                      <DollarSign className="h-4 w-4 mr-2" />
                      Edit pricing
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onCreateTask(vehicle)}>
                      <ClipboardCheck className="h-4 w-4 mr-2" />
                      Create task
                    </DropdownMenuItem>
                    {onBlockDates && (
                      <PermissionGuard minRole="manager">
                        <DropdownMenuItem onClick={() => onBlockDates(vehicle)}>
                          <Ban className="h-4 w-4 mr-2" />
                          Block dates
                        </DropdownMenuItem>
                      </PermissionGuard>
                    )}
                  </>
                )}
                {listingMenuItems}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => onViewDetails(vehicle)}>
                  View details
                </DropdownMenuItem>
                <PermissionGuard minRole="manager">
                  {onArchive && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => onArchive(vehicle)}>
                        <Archive className="h-4 w-4 mr-2" />
                        Archive vehicle
                      </DropdownMenuItem>
                    </>
                  )}
                </PermissionGuard>
                <PermissionGuard role="owner">
                  {onDelete && (
                    <DropdownMenuItem
                      onClick={() => onDelete(vehicle)}
                      className="text-destructive-text focus:text-destructive-text focus:bg-destructive/10"
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      Delete vehicle…
                    </DropdownMenuItem>
                  )}
                </PermissionGuard>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Task badge — bottom-right */}
          {taskCount > 0 && (
            <div className="absolute bottom-3 right-3">
              <Badge
                variant={photoTaskBadgeVariant}
                className={cn('shadow-sm', !taskNeedsAttention && 'bg-background/95 text-foreground border-border/60')}
                aria-label={taskCountLabel}
              >
                {taskCount} {taskCount === 1 ? 'task' : 'tasks'}
              </Badge>
            </div>
          )}
        </div>

        {/* Info section */}
        <div className="flex-1 p-4 space-y-2">
          {/* The name has the card's full width and up to two lines (the end of a model name is what
              tells cars apart); the year and the price share the line below it. */}
          <p className="row-title text-base text-foreground leading-snug">
            {/* A 42 px target on touch widths (a 768 tablet included) without a taller line: the
                padding is taken back by the negative margin, and the clamp sits on the inner span so the
                padding never shows a third line. */}
            <button
              type="button"
              className="block w-full py-2.5 -my-2.5 lg:py-0 lg:my-0 text-left hover:text-primary-text transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              onClick={() => onViewDetails(vehicle)}
            >
              <span className="block line-clamp-2 break-words">{vehicle.name}</span>
            </button>
          </p>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              {subtitle && <p className="text-sm text-muted-foreground truncate">{subtitle}</p>}
            </div>

            {!isRetired && (
              <div className="flex items-start gap-1 flex-shrink-0">
                <div className="text-right">
                  <div className="text-lg font-bold text-foreground leading-tight">
                    {money(vehicle.current_rate)}
                    <span className="text-xs font-normal text-muted-foreground">/day</span>
                  </div>
                  {(vehicle.rate_3hr || vehicle.rate_6hr) && (
                    <div className="flex gap-1.5 justify-end mt-0.5">
                      {vehicle.rate_3hr && (
                        <span className="text-xs text-muted-foreground">3h {money(vehicle.rate_3hr)}</span>
                      )}
                      {vehicle.rate_6hr && (
                        <span className="text-xs text-muted-foreground">6h {money(vehicle.rate_6hr)}</span>
                      )}
                    </div>
                  )}
                </div>
                {hasRariSuggestion && (
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-10 w-10 lg:h-6 lg:w-6 text-accent-text hover:text-accent-text -mt-0.5"
                          aria-label={`MotorIQ suggests a rate change for ${vehicle.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditPrice(vehicle);
                          }}
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>MotorIQ suggests a rate change</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                )}
              </div>
            )}
          </div>

          {/* Meta row — combined, muted. Built from the parts that are present and joined with a
              dot, so the line never opens or closes on a stray separator. */}
          {!isRetired && (() => {
            const parts: { key: string; node: React.ReactNode }[] = [];
            if (opsLabel) {
              parts.push({
                key: 'ops',
                node: (
                  <span className="inline-flex items-center gap-1">
                    <StatusIcon className="h-3 w-3" aria-hidden="true" />
                    {opsLabel}
                  </span>
                ),
              });
            }
            if (photoCount !== undefined) {
              parts.push({
                key: 'photos',
                node: (
                  <span
                    className={cn('inline-flex items-center gap-1', photoBadgeColor)}
                    title={`${photoCount} of 11 photos. A complete listing has 11.`}
                  >
                    <Camera className="h-3 w-3" aria-hidden="true" />
                    <span aria-label={`${photoCount} of 11 photos`}>{photoCount}/11</span>
                  </span>
                ),
              });
            }
            if (activeBooking) {
              parts.push({
                key: 'rental',
                node: (
                  <span className="inline-flex items-center gap-1 truncate max-w-[140px]">
                    <Car className="h-3 w-3" aria-hidden="true" />
                    {activeBooking.customer_name}
                  </span>
                ),
              });
            } else if (nextBooking) {
              parts.push({
                key: 'next',
                node: (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3" aria-hidden="true" />
                    Next {nextBookingText}
                  </span>
                ),
              });
            }
            if (vehicle.license_plate) {
              parts.push({ key: 'plate', node: <span>{vehicle.license_plate}</span> });
            }
            // The booking site is named only when this car is the exception.
            if (listingNote) {
              parts.push({
                key: 'listing',
                node: (
                  <span>
                    {listingNote}
                    {!isListed && listingBlocker ? `: ${listingBlocker.charAt(0).toLowerCase()}${listingBlocker.slice(1)}` : ''}
                  </span>
                ),
              });
            }
            if (parts.length === 0) return null;
            return (
              <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap pt-1">
                {parts.map((part, i) => (
                  <span key={part.key} className="inline-flex items-center gap-2 min-w-0">
                    {i > 0 && <span className="text-muted-foreground/40" aria-hidden="true">·</span>}
                    {part.node}
                  </span>
                ))}
              </div>
            );
          })()}
        </div>
      </Card>
    </motion.div>
  );
});

FleetVehicleCard.displayName = 'FleetVehicleCard';
