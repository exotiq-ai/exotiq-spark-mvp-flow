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

  // Determine the display status label and styling
  const getStatusDisplay = () => {
    // `dot` colours the marker on the grid card, where the chip itself is opaque so it reads on any photo.
    if (isRetired) return { label: 'Retired', dot: 'bg-muted-foreground', className: 'border-muted-foreground/50 bg-muted/50 text-muted-foreground' };
    if (isOutOfService) return {
      label: oosReturnLabel ? `Out of Service · back ${oosReturnLabel}` : 'Out of Service',
      dot: 'bg-amber-500',
      className: 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400',
    };
    if (blockedUntil) return {
      label: blockedReasonLabel ? `Blocked · ${blockedReasonLabel}` : 'Blocked',
      dot: 'bg-slate-400',
      className: 'border-slate-400/50 bg-slate-500/10 text-slate-600 dark:text-slate-300',
    };
    if (isWithRenter) return { label: 'With Renter', dot: 'bg-primary', className: 'border-primary/50 bg-primary/10 text-primary' };
    if (hasActiveBooking) return { label: 'On Rental', dot: 'bg-primary', className: 'border-primary/50 bg-primary/10 text-primary' };
    if (nextBooking) return { label: 'Booked', dot: 'bg-accent', className: 'border-accent/50 bg-accent/10 text-accent' };
    return { label: 'Available', dot: 'bg-success', className: 'border-success/50 bg-success/10 text-success-text' };

  };

  const statusDisplay = getStatusDisplay();

  // Public listing state
  const isListed = vehicle.marketplace_visible !== false;
  const listingChip = !marketplaceLive
    ? null
    : vehicle.marketplace_unlisted === true
      ? 'Link only'
      : isListed
        ? 'On booking site'
        : 'Not public';
  const listingDotClass = listingChip === 'On booking site' ? 'bg-emerald-500' : 'bg-muted-foreground';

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

  // Quick status actions for ops mode (hide for retired)
  const quickStatusActions = !isRetired ? (OPS_STATUS_CONFIG[opsStatus]?.nextStates || []) : [];

  // Has Rari pricing suggestion
  const hasRariSuggestion = !isRetired && hasRateSuggestion;

  // ============================================================
  // OPS MODE (mobile) — unchanged horizontal layout
  // ============================================================
  if (isOpsMode) {
    return (
      <motion.div
        ref={ref}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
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
            <div className="relative flex-shrink-0 self-start">
              <VehicleThumbnail
                vehicleName={vehicle.name}
                imageUrl={vehicle.image_url}
                size="md"
                onClick={() => onViewDetails(vehicle)}
                badge={taskCount > 0 ? (
                  <Badge variant="destructive" className="h-5 w-5 p-0 flex items-center justify-center text-xs">
                    {taskCount}
                  </Badge>
                ) : undefined}
              />
            </div>

            <div className="flex-1 min-w-0">
              <h3 className="font-semibold text-foreground line-clamp-2 leading-snug">{vehicle.name}</h3>
              <p className="text-sm text-muted-foreground truncate">
                {vehicle.year} {vehicle.make} {vehicle.model}
              </p>

              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                {!isRetired && opsStatus !== 'not_set' ? (
                  <Badge variant="outline" className={cn('text-xs', statusConfig.bgColor, statusConfig.borderColor, statusConfig.color)}>
                    <StatusIcon className="h-3 w-3 mr-1" />
                    {statusConfig.label}
                  </Badge>
                ) : (
                  <Badge variant="outline" className={cn('text-xs', statusDisplay.className)}>
                    {statusDisplay.label}
                  </Badge>
                )}
                {vehicle.license_plate && (
                  <span className="text-xs text-muted-foreground">{vehicle.license_plate}</span>
                )}
              </div>

              {!isRetired && quickStatusActions.length > 0 && (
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
                        Mark {nextConfig.label}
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
    const opsLabelRow = !isRetired && opsStatus !== 'not_set' ? statusConfig.label : null;
    const photoColor = photoCount === undefined
      ? ''
      : photoCount >= 8
        ? 'text-success-text'
        : photoCount >= 4
          ? 'text-amber-700 dark:text-amber-400'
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
        {onSelectChange && (
          <div
            className="flex-shrink-0 w-6 flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <Checkbox
              checked={isSelected}
              onCheckedChange={(checked) => onSelectChange(vehicle.id, !!checked)}
              aria-label={`Select ${vehicle.name}`}
            />
          </div>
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
            <h3 className="font-semibold text-foreground truncate leading-tight" title={vehicle.name}>
              {vehicle.name}
            </h3>
            <Badge
              variant="outline"
              className={cn('text-xs py-0 px-1.5 h-5 font-medium flex-shrink-0', statusDisplay.className)}
            >
              {statusDisplay.label}
            </Badge>
            {listingChip && (
              <Badge
                variant="outline"
                className="text-xs py-0 px-1.5 h-5 font-medium flex-shrink-0 border-border bg-muted text-muted-foreground"
              >
                {listingChip}
              </Badge>
            )}
            {!isRetired && taskCount > 0 && (
              <Badge variant="destructive" className="text-xs py-0 px-1.5 h-5 flex-shrink-0">
                {taskCount} {taskCount === 1 ? 'task' : 'tasks'}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground truncate mt-0.5">
            {vehicle.year} {vehicle.make} {vehicle.model}
          </p>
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
                      className="h-6 w-6 text-primary hover:text-primary"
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
              <Button variant="ghost" size="icon" className="h-10 w-10 sm:h-8 sm:w-8" aria-label={`Actions for ${vehicle.name}`}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <PermissionGuard minRole="manager">
                {onEdit && (
                  <DropdownMenuItem onClick={() => onEdit(vehicle)}>
                    <Pencil className="h-4 w-4 mr-2" />
                    Edit Vehicle
                  </DropdownMenuItem>
                )}
              </PermissionGuard>
              {!isRetired && (
                <>
                  <DropdownMenuItem onClick={() => onEditPrice(vehicle)}>
                    <DollarSign className="h-4 w-4 mr-2" />
                    Edit Pricing
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onCreateTask(vehicle)}>
                    <ClipboardCheck className="h-4 w-4 mr-2" />
                    Create Task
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
                View Details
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
  const opsLabel = !isRetired && opsStatus !== 'not_set' ? statusConfig.label : null;
  const photoBadgeColor = photoCount === undefined
    ? ''
    : photoCount >= 8
      ? 'text-success-text'
      : photoCount >= 4
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-muted-foreground';

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: isRetired ? 0 : -2 }}
      transition={{ duration: 0.2 }}
      onHoverStart={() => setIsHovered(true)}
      onHoverEnd={() => setIsHovered(false)}
    >
      <Card
        className={cn(
          'overflow-hidden transition-all duration-300 group p-0',
          !isRetired && 'hover:shadow-xl hover:border-primary/20',
          isRetired && 'opacity-50 grayscale',
          className
        )}
      >
        {/* Image section */}
        <div
          className="relative w-full aspect-[16/10] bg-muted overflow-hidden cursor-pointer"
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

          {/* Top-left: selection checkbox OR status badge */}
          {/* right-14 keeps the chips clear of the actions menu; they wrap on narrow cards. Chips are
              opaque with a coloured dot so they read on light and dark photos alike. */}
          <div className="absolute top-3 left-3 right-14 flex flex-wrap items-center gap-2">
            {onSelectChange ? (
              <div
                className="bg-background/90 backdrop-blur-sm rounded-md p-1 shadow-sm"
                onClick={(e) => e.stopPropagation()}
              >
                <Checkbox
                  checked={isSelected}
                  onCheckedChange={(checked) => onSelectChange(vehicle.id, !!checked)}
                  aria-label={`Select ${vehicle.name}`}
                />
              </div>
            ) : null}
            <Badge
              variant="outline"
              className="text-xs shadow-sm border-border/60 bg-background/95 text-foreground"
            >
              <span className={cn('mr-1.5 h-2 w-2 rounded-full flex-shrink-0', statusDisplay.dot)} aria-hidden="true" />
              {statusDisplay.label}
            </Badge>
            {listingChip && (
              <Badge
                variant="outline"
                className="text-xs shadow-sm border-border/60 bg-background/95 text-foreground"
              >
                <span className={cn('mr-1.5 h-2 w-2 rounded-full flex-shrink-0', listingDotClass)} aria-hidden="true" />
                {listingChip}
              </Badge>
            )}
          </div>

          {/* Top-right: actions menu */}
          <div className="absolute top-2 right-2" onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 sm:h-8 sm:w-8 bg-background/80 backdrop-blur-md hover:bg-background shadow-sm"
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
                      Edit Vehicle
                    </DropdownMenuItem>
                  )}
                </PermissionGuard>
                {!isRetired && (
                  <>
                    <DropdownMenuItem onClick={() => onEditPrice(vehicle)}>
                      <DollarSign className="h-4 w-4 mr-2" />
                      Edit Pricing
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onCreateTask(vehicle)}>
                      <ClipboardCheck className="h-4 w-4 mr-2" />
                      Create Task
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
                  View Details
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
              <Badge variant="destructive" className="shadow-sm">
                {taskCount} {taskCount === 1 ? 'task' : 'tasks'}
              </Badge>
            </div>
          )}
        </div>

        {/* Info section */}
        <div className="p-4 space-y-2">
          {/* Name + price row */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-foreground leading-tight" title={vehicle.name}>
                <button
                  type="button"
                  className="block max-w-full truncate text-left hover:text-primary transition-colors"
                  onClick={() => onViewDetails(vehicle)}
                >
                  {vehicle.name}
                </button>
              </h3>
              <p className="text-sm text-muted-foreground truncate mt-0.5">
                {vehicle.year} {vehicle.make} {vehicle.model}
              </p>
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
                          className="h-6 w-6 text-primary hover:text-primary -mt-0.5"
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

          {/* Meta row — combined, muted */}
          {!isRetired && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap pt-1">
              {opsLabel && (
                <span className="inline-flex items-center gap-1">
                  <StatusIcon className={cn('h-3 w-3', statusConfig.color)} />
                  <span className={statusConfig.color}>{opsLabel}</span>
                </span>
              )}

              {photoCount !== undefined && (
                <>
                  {opsLabel && <span className="text-muted-foreground/40">·</span>}
                  <span
                    className={cn('inline-flex items-center gap-1', photoBadgeColor)}
                    title={`${photoCount} of 11 photos. A complete listing has 11.`}
                  >
                    <Camera className="h-3 w-3" />
                    <span aria-label={`${photoCount} of 11 photos`}>{photoCount}/11</span>
                  </span>
                </>
              )}

              {activeBooking && (
                <>
                  <span className="text-muted-foreground/40">·</span>
                  <span className="inline-flex items-center gap-1 truncate max-w-[140px]">
                    <Car className="h-3 w-3" />
                    {activeBooking.customer_name}
                  </span>
                </>
              )}

              {nextBooking && !activeBooking && (
                <>
                  <span className="text-muted-foreground/40">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    Next {nextBookingText}
                  </span>
                </>
              )}

              {vehicle.license_plate && (
                <>
                  <span className="text-muted-foreground/40">·</span>
                  <span>{vehicle.license_plate}</span>
                </>
              )}

              {marketplaceLive && !isListed && listingBlocker && (
                <>
                  <span className="text-muted-foreground/40">·</span>
                  <span className="text-amber-700 dark:text-amber-400">{listingBlocker}</span>
                </>
              )}
            </div>
          )}
        </div>
      </Card>
    </motion.div>
  );
});

FleetVehicleCard.displayName = 'FleetVehicleCard';
