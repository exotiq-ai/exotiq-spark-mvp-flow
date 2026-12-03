import { useState, useEffect, useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";

import { generateVehicleColors, findOverlappingBookingIds, dayHasBookingConflict } from "@/lib/conflictDetection";
import { getBookingStatusBadgeClass, getBookingStatusLabel, isPendingStatus, isConfirmedStatus } from "@/lib/bookingStatus";
import {
  CALENDAR_BUSY_DAY,
  calendarSummary,
  calendarVisibleBookings,
  isBusyCalendarDay,
  isLiveCalendarBooking,
} from "@/lib/calendarBookings";
import type { Tables } from "@/integrations/supabase/types";
import { VehicleImageDialog } from "@/components/dialogs/VehicleImageDialog";
import { EnhancedBookingDialog } from "@/components/dialogs/EnhancedBookingDialog";
import { CustomerProfileDialog } from "@/components/dialogs/CustomerProfileDialog";
import { useFleet } from "@/contexts/FleetContext";
import { RealtimeIndicator } from "@/components/common/RealtimeIndicator";
import { downloadICS, bookingsToCalendarEvents } from "@/lib/calendarExport";
import { resolveVehicleImage } from "@/lib/vehicleImageMapping";
import { useTeam } from "@/contexts/TeamContext";
import { useToast } from "@/hooks/use-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { useDebounce } from "@/hooks/useDebounce";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Drawer, 
  DrawerContent, 
  DrawerHeader, 
  DrawerTitle,
  DrawerDescription 
} from "@/components/ui/drawer";
import { 
  ChevronLeft, 
  ChevronRight, 
  Calendar as CalendarIcon,
  Filter,
  AlertTriangle,
  Download,
  ExternalLink,
  X,
  Phone,
  Mail,
  CreditCard,
  MapPin,
  Clock,
  DollarSign,
  User,
  TrendingUp,
  Search,
  LayoutGrid,
  List,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, isSameMonth, startOfDay, addDays, differenceInHours } from "date-fns";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatCurrency, cn } from "@/lib/utils";

type Booking = Tables<"bookings">;
type Vehicle = Tables<"vehicles">;

/** The month grid's column headers by name, Sunday first (the phone shows "S", "M", ...). */
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface BookingCalendarProps {
  onNavigateToModule?: (moduleId: string, context?: Record<string, string>) => void;
}

/** Compact control sizes start at lg: a 768 px tablet is a touch device. */
const ICON_BUTTON = "h-10 w-10 lg:h-8 lg:w-8";
const FILTER_CHIP =
  "inline-flex items-center gap-1.5 px-3 lg:px-2.5 min-h-[40px] lg:min-h-0 lg:py-1 rounded-full text-xs font-medium border transition-colors";
/** A cancelled booking shown on request: grey and struck through, never in a status colour. */
const CANCELLED_TEXT = "line-through text-muted-foreground";

// Booking Preview Card Component
const BookingPreviewCard = ({ 
  booking, 
  vehicle, 
  onViewDetails,
  onCustomerClick
}: { 
  booking: Booking; 
  vehicle: Vehicle | undefined; 
  onViewDetails: () => void;
  onCustomerClick?: (customerId: string) => void;
}) => {
  const { currentTeam } = useTeam();
  const allowStockImages = !!currentTeam?.is_demo_account;
  const vehicleImage = vehicle ? resolveVehicleImage(vehicle, allowStockImages) : null;
  
  return (
    <div className="w-72">
      {vehicleImage && (
        <div className="relative h-32 -mx-4 -mt-4 mb-3 overflow-hidden rounded-t-md">
          <img src={vehicleImage} alt={vehicle?.name} className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
          <div className="absolute bottom-2 left-3 right-3">
            <p className="row-title text-white text-sm truncate">{vehicle?.name}</p>
            <p className="text-white/80 text-xs">{formatCurrency(Number(vehicle?.current_rate || 0))}/day</p>
          </div>
        </div>
      )}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-muted-foreground" />
          {booking.customer_id && onCustomerClick ? (
            <button
              type="button"
              className="font-medium text-sm text-left hover:text-primary transition-colors"
              onClick={(e) => { e.stopPropagation(); if (booking.customer_id) onCustomerClick(booking.customer_id); }}
            >{booking.customer_name}</button>
          ) : (
            <span className="font-medium text-sm">{booking.customer_name}</span>
          )}
          <Badge variant="outline" className={`ml-auto text-xs ${getBookingStatusBadgeClass(booking.status)}`}>{getBookingStatusLabel(booking.status)}</Badge>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Clock className="h-3 w-3" />
          <span>{format(new Date(booking.start_date), 'MMM d, h:mm a')} → {format(new Date(booking.end_date), 'MMM d, h:mm a')}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <MapPin className="h-3 w-3" />
          <span className="truncate">{booking.pickup_location}</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <DollarSign className="h-3 w-3 text-muted-foreground" />
          <span className="font-semibold tabular-nums">{formatCurrency(Number(booking.total_value))}</span>
        </div>
      </div>
      <div className="flex gap-2 mt-3 pt-3 border-t">
        {booking.customer_phone && (
          <Button variant="outline" size="sm" className="flex-1 h-8 text-xs"
            onClick={(e) => { e.stopPropagation(); window.location.href = `tel:${booking.customer_phone}`; }}>
            <Phone className="h-3 w-3 mr-1" />Call
          </Button>
        )}
        {booking.customer_email && (
          <Button variant="outline" size="sm" className="flex-1 h-8 text-xs"
            onClick={(e) => { e.stopPropagation(); window.location.href = `mailto:${booking.customer_email}`; }}>
            <Mail className="h-3 w-3 mr-1" />Email
          </Button>
        )}
        <Button size="sm" className="flex-1 h-8 text-xs"
          onClick={(e) => { e.stopPropagation(); onViewDetails(); }}>
          <CreditCard className="h-3 w-3 mr-1" />Details
        </Button>
      </div>
    </div>
  );
};

// Day Detail Content — shared between side panel and drawer
const DayDetailContent = ({
  selectedDate,
  selectedDayBookings,
  vehicles,
  vehicleColors,
  onBookingClick,
  goToCustomerProfile,
}: {
  selectedDate: Date;
  selectedDayBookings: Booking[];
  vehicles: Vehicle[];
  vehicleColors: Record<string, string>;
  onBookingClick: (id: string) => void;
  goToCustomerProfile: (id: string) => void;
}) => {
  const { currentTeam: dayListTeam } = useTeam();
  const allowStockImages = !!dayListTeam?.is_demo_account;
  // Cancelled bookings (only listed when "Show cancelled" is on) never add to the day's figures.
  const daySummary = calendarSummary(selectedDayBookings);
  return (

    <>
      {/* Stats Bar */}
      <div className="grid grid-cols-3 divide-x divide-border/60 border-b border-border/60 pb-3 mb-1">
        <div className="pr-3">
          <div className="text-lg font-semibold tabular-nums">{daySummary.totalBookings}</div>
          <div className="text-xs text-muted-foreground">Bookings</div>
        </div>
        <div className="px-3">
          <div className="text-lg font-semibold tabular-nums">
            {formatCurrency(daySummary.totalRevenue)}
          </div>
          <div className="text-xs text-muted-foreground">Booked value</div>
        </div>
        <div className="pl-3">
          <div className="text-lg font-semibold tabular-nums">
            {daySummary.activeVehicles}
          </div>
          <div className="text-xs text-muted-foreground">Vehicles</div>
        </div>
      </div>

      {/* Bookings List */}
      <div className="divide-y divide-border/60">
        {selectedDayBookings.length === 0 ? (
          <div className="text-center py-10 text-muted-foreground">
            <CalendarIcon className="w-10 h-10 mx-auto mb-3 opacity-20" />
            <p className="font-medium text-sm">No bookings on this date</p>
            <p className="text-xs mt-1">Select another day or create a new booking.</p>
          </div>
        ) : (
          selectedDayBookings.map((booking) => {
            const vehicle = vehicles.find(v => v.id === booking.vehicle_id);
            const vehicleColor = booking.vehicle_id ? vehicleColors[booking.vehicle_id] : undefined;
            const vehicleImage = vehicle ? resolveVehicleImage(vehicle, allowStockImages) : null;
            const isCancelled = !isLiveCalendarBooking(booking);

            return (
              <div
                key={booking.id}
                onClick={() => onBookingClick(booking.id)}
                className="relative py-3 cursor-pointer group"
              >
                <div className="relative">
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      {vehicleImage && (
                        <div className="w-9 h-9 rounded-lg overflow-hidden flex-shrink-0">
                          <img src={vehicleImage} alt={vehicle?.name} className="w-full h-full object-cover" />
                        </div>
                      )}
                      <div>
                        <p className={`row-title text-sm group-hover:text-primary-text transition-colors leading-tight ${isCancelled ? CANCELLED_TEXT : ''}`}>
                          <span className="inline-block h-2 w-2 rounded-full mr-1.5 align-middle" style={{ backgroundColor: isCancelled ? 'hsl(var(--muted-foreground))' : vehicleColor || '#888' }} aria-hidden="true" />
                          {vehicle?.name || booking.vehicle_name || 'Unknown'}
                        </p>
                        {booking.customer_id ? (
                          <button
                            type="button"
                            className="block text-left text-xs text-muted-foreground hover:text-primary transition-colors py-2 -my-1 lg:py-0 lg:my-0"
                            onClick={(e) => { e.stopPropagation(); if (booking.customer_id) goToCustomerProfile(booking.customer_id); }}
                          >{booking.customer_name}</button>
                        ) : (
                          <p className="text-xs text-muted-foreground">{booking.customer_name}</p>
                        )}
                      </div>
                    </div>
                    <Badge variant="outline" className={`text-xs flex-shrink-0 ${getBookingStatusBadgeClass(booking.status)}`}>{getBookingStatusLabel(booking.status)}</Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-xs mb-1.5">
                    <div className="flex items-center gap-1 text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {format(new Date(booking.start_date), 'h:mm a')}
                    </div>
                    <div className="flex items-center gap-1 text-muted-foreground">
                      <MapPin className="h-3 w-3" />
                      <span className="truncate">{booking.pickup_location}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className={`font-semibold text-sm tabular-nums ${isCancelled ? CANCELLED_TEXT : ''}`}>
                      {formatCurrency(Number(booking.total_value))}
                    </span>
                    <div className="flex gap-0.5">
                      {booking.customer_phone && (
                        <Button variant="ghost" size="icon" className="h-10 w-10 lg:h-8 lg:w-8" aria-label={`Call ${booking.customer_name}`}
                          onClick={(e) => { e.stopPropagation(); window.location.href = `tel:${booking.customer_phone}`; }}>
                          <Phone className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {booking.customer_email && (
                        <Button variant="ghost" size="icon" className="h-10 w-10 lg:h-8 lg:w-8" aria-label={`Email ${booking.customer_name}`}
                          onClick={(e) => { e.stopPropagation(); window.location.href = `mailto:${booking.customer_email}`; }}>
                          <Mail className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button variant="ghost" size="icon" className="h-10 w-10 lg:h-8 lg:w-8" aria-label="Open booking"
                        onClick={(e) => { e.stopPropagation(); onBookingClick(booking.id); }}>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
};

export const BookingCalendar = ({ onNavigateToModule }: BookingCalendarProps) => {
  const { currentTeam: calendarTeam } = useTeam();
  const allowStockImages = !!calendarTeam?.is_demo_account;
  const fleet = useLocationFilteredFleet();
  const bookings: Booking[] = fleet.bookings;
  const vehicles: Vehicle[] = fleet.vehicles;
  const { customers } = useFleet();
  const [profileCustomerId, setProfileCustomerId] = useState<string | null>(null);
  const openCustomerProfile = (customerId: string) => setProfileCustomerId(customerId);
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedVehicle, setSelectedVehicle] = useState<string>("all");
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  const [focusedDateIndex, setFocusedDateIndex] = useState<number>(0);
  const [showVehicleImage, setShowVehicleImage] = useState(false);
  const [showRealtimeUpdate, setShowRealtimeUpdate] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 250);
  const [statusFilters, setStatusFilters] = useState<Set<string>>(new Set());
  // Cancelled, declined, refunded and lapsed bookings are left out unless the operator asks for them.
  const [showCancelled, setShowCancelled] = useState(false);
  const [selectedVehicleDetails, setSelectedVehicleDetails] = useState<{
    name: string; make: string; model: string; year: number; status: string; dailyRate: number;
  } | null>(null);

  useEffect(() => {
    const previousCount = bookings.length;
    return () => {
      if (bookings.length !== previousCount) setShowRealtimeUpdate(true);
    };
  }, [bookings.length]);

  const handleVehicleClick = (vehicleId: string) => {
    const vehicle = vehicles.find(v => v.id === vehicleId);
    if (vehicle) {
      setSelectedVehicleDetails({
        name: vehicle.name, make: vehicle.make, model: vehicle.model,
        year: vehicle.year, status: vehicle.status || "available", dailyRate: Number(vehicle.current_rate),
      });
      setShowVehicleImage(true);
    }
  };

  const handleBookingClick = (bookingId: string) => setSelectedBookingId(bookingId);

  const handleExportCalendar = () => {
    const vehicleMap = vehicles.reduce((acc, v) => ({ ...acc, [v.id]: v.name }), {} as Record<string, string>);
    // A cancelled booking never goes into someone's calendar, shown here or not.
    const events = bookingsToCalendarEvents(filteredBookings.filter(isLiveCalendarBooking), vehicleMap);
    const monthName = format(currentDate, "MMMM-yyyy");
    downloadICS(events, `bookings-${monthName}.ics`);
    toast({ 
      title: "Calendar exported", 
      description: `${events.length} bookings exported. Import the .ics file into Google Calendar via Settings → Import & Export.` 
    });
  };

  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(currentDate);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const vehicleColors = generateVehicleColors(vehicles.map(v => v.id));

  // Week view date range
  const weekStart = startOfDay(currentDate);
  const weekDays = useMemo(() => 
    eachDayOfInterval({ start: weekStart, end: addDays(weekStart, 6) }),
    [weekStart.getTime()]
  );

  // Determine the date range based on view mode
  const viewStart = viewMode === 'month' ? monthStart : weekStart;
  const viewEnd = viewMode === 'month' ? monthEnd : addDays(weekStart, 6);

  // Every booking in the month or week on screen, for the chosen car: all statuses.
  const windowBookings = useMemo(() => {
    return bookings.filter(booking => {
      if (selectedVehicle !== "all" && booking.vehicle_id !== selectedVehicle) return false;
      const bookingStart = new Date(booking.start_date);
      const bookingEnd = new Date(booking.end_date);
      return bookingStart <= viewEnd && bookingEnd >= viewStart;
    });
  }, [bookings, selectedVehicle, viewStart.getTime(), viewEnd.getTime()]);

  const cancelledInView = useMemo(
    () => windowBookings.filter((b) => !isLiveCalendarBooking(b)).length,
    [windowBookings],
  );

  // What the calendar works with: live bookings, plus the cancelled ones only when asked for
  // (the same rule as the Overview tab, src/lib/calendarBookings.ts).
  const allFilteredBookings = useMemo(
    () => calendarVisibleBookings(windowBookings, showCancelled),
    [windowBookings, showCancelled],
  );

  // Bookings that overlap another live booking for the same car. Cancelled, completed, declined,
  // refunded and lapsed bookings never count (see findOverlappingBookingIds).
  const conflictBookingIds = useMemo(
    () => findOverlappingBookingIds(allFilteredBookings),
    [allFilteredBookings],
  );

  // Helper: "returns soon" = end_date within 48h from now
  const returnsSoonIds = useMemo(() => {
    const now = new Date();
    const ids = new Set<string>();
    allFilteredBookings.forEach(b => {
      const hoursUntilEnd = differenceInHours(new Date(b.end_date), now);
      if (hoursUntilEnd >= 0 && hoursUntilEnd <= 48 && b.status !== 'completed' && isLiveCalendarBooking(b)) {
        ids.add(b.id);
      }
    });
    return ids;
  }, [allFilteredBookings]);

  // Status filter counts
  const filterCounts = useMemo(() => ({
    pending: allFilteredBookings.filter(b => isPendingStatus(b.status)).length,
    confirmed: allFilteredBookings.filter(b => isConfirmedStatus(b.status)).length,
    conflicts: conflictBookingIds.size,
    returns: returnsSoonIds.size,
  }), [allFilteredBookings, conflictBookingIds, returnsSoonIds]);

  const toggleStatusFilter = (filter: string) => {
    setStatusFilters(prev => {
      const next = new Set(prev);
      if (next.has(filter)) next.delete(filter); else next.add(filter);
      return next;
    });
  };

  const filteredBookings = useMemo(() => {
    let result = allFilteredBookings;

    // Apply search filter
    if (debouncedSearch.trim()) {
      const q = debouncedSearch.toLowerCase();
      result = result.filter(booking => {
        const vehicle = vehicles.find(v => v.id === booking.vehicle_id);
        return (
          booking.customer_name?.toLowerCase().includes(q) ||
          vehicle?.name?.toLowerCase().includes(q) ||
          vehicle?.make?.toLowerCase().includes(q) ||
          vehicle?.model?.toLowerCase().includes(q)
        );
      });
    }

    // Apply status filters (union)
    if (statusFilters.size > 0) {
      result = result.filter(booking => {
        if (statusFilters.has('pending') && isPendingStatus(booking.status)) return true;
        if (statusFilters.has('confirmed') && isConfirmedStatus(booking.status)) return true;
        if (statusFilters.has('conflicts') && conflictBookingIds.has(booking.id)) return true;
        if (statusFilters.has('returns') && returnsSoonIds.has(booking.id)) return true;
        return false;
      });
    }

    return result;
  }, [allFilteredBookings, debouncedSearch, vehicles, statusFilters, conflictBookingIds, returnsSoonIds]);

  const isSearchActive = debouncedSearch.trim().length > 0;
  const isFilterActive = statusFilters.size > 0;
  // Phone: the car filter, search, status chips and export wait behind one "Filters" button, so the
  // month is the first thing under the header (eight controls used to come before it).
  const [phoneFiltersOpen, setPhoneFiltersOpen] = useState(false);
  const activeFilterCount =
    statusFilters.size + (selectedVehicle !== 'all' ? 1 : 0) + (isSearchActive ? 1 : 0) + (showCancelled ? 1 : 0);
  // One car filter, placed beside the view switch from sm and inside the Filters panel on a phone.
  const vehicleSelect = (
    <Select value={selectedVehicle} onValueChange={setSelectedVehicle}>
      <SelectTrigger className="w-full sm:w-[170px] h-10 lg:h-8 text-sm" aria-label="Filter by vehicle">
        <Filter className="h-3.5 w-3.5 mr-1.5 flex-shrink-0" />
        <SelectValue placeholder="All vehicles" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All vehicles</SelectItem>
        {vehicles.map((vehicle) => <SelectItem key={vehicle.id} value={vehicle.id}>{vehicle.name}</SelectItem>)}
      </SelectContent>
    </Select>
  );

  // Summary line: bookings, their value and the cars involved. Live bookings only, even while
  // cancelled ones are shown in the grid.
  const monthStats = useMemo(() => ({
    ...calendarSummary(filteredBookings),
    conflictDays: daysInMonth.filter(d => dayHasBookingConflict(getBookingsForDayStatic(filteredBookings, d))).length,
  }), [filteredBookings, daysInMonth]);
  const liveFilteredCount = monthStats.totalBookings;
  const liveTotalCount = useMemo(() => allFilteredBookings.filter(isLiveCalendarBooking).length, [allFilteredBookings]);

  const getBookingsForDay = (day: Date) => getBookingsForDayStatic(filteredBookings, day);
  const hasConflicts = (day: Date) => dayHasBookingConflict(getBookingsForDay(day));

  const navigatePrev = () => {
    if (viewMode === 'month') {
      setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1));
    } else {
      setCurrentDate(addDays(currentDate, -7));
    }
    setSelectedDate(undefined); setDrawerOpen(false);
  };
  const navigateNext = () => {
    if (viewMode === 'month') {
      setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1));
    } else {
      setCurrentDate(addDays(currentDate, 7));
    }
    setSelectedDate(undefined); setDrawerOpen(false);
  };
  const goToToday = () => { setCurrentDate(new Date()); setSelectedDate(undefined); setDrawerOpen(false); };
  const clearSelection = () => { setSelectedDate(undefined); setDrawerOpen(false); };

  const handleDayClick = (day: Date) => {
    const isSelected = selectedDate && isSameDay(day, selectedDate);
    if (isSelected) {
      clearSelection();
    } else {
      setSelectedDate(day);
      if (isMobile) setDrawerOpen(true);
    }
  };

  const selectedDayBookings = selectedDate ? getBookingsForDay(selectedDate) : [];
  const selectedDayLiveCount = selectedDayBookings.filter(isLiveCalendarBooking).length;

  const handleKeyDown = (e: React.KeyboardEvent, dayIndex: number, day: Date) => {
    const totalDays = daysInMonth.length;
    let newIndex = dayIndex;
    switch (e.key) {
      case 'ArrowRight': e.preventDefault(); newIndex = Math.min(dayIndex + 1, totalDays - 1); break;
      case 'ArrowLeft': e.preventDefault(); newIndex = Math.max(dayIndex - 1, 0); break;
      case 'ArrowDown': e.preventDefault(); newIndex = Math.min(dayIndex + 7, totalDays - 1); break;
      case 'ArrowUp': e.preventDefault(); newIndex = Math.max(dayIndex - 7, 0); break;
      case 'Enter': case ' ': e.preventDefault(); handleDayClick(day); return;
      case 'Escape': e.preventDefault(); clearSelection(); return;
      default: return;
    }
    setFocusedDateIndex(newIndex);
    const cells = document.querySelectorAll('[data-calendar-day]');
    if (cells[newIndex]) (cells[newIndex] as HTMLElement).focus();
  };

  const isCurrentMonth = isSameMonth(currentDate, new Date());

  // Day header labels (each column header is named by the full weekday, since a phone shows one letter)
  const dayHeaders = isMobile 
    ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] 
    : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const showDesktopPanel = selectedDate && !isMobile;

  return (
    <>
      <RealtimeIndicator show={showRealtimeUpdate} message="📅 Calendar updated" />
      
      {selectedVehicleDetails && (
        <VehicleImageDialog
          open={showVehicleImage}
          onOpenChange={setShowVehicleImage}
          vehicleName={selectedVehicleDetails.name}
          vehicleDetails={selectedVehicleDetails}
        />
      )}

      <EnhancedBookingDialog
        open={!!selectedBookingId}
        onOpenChange={(open) => !open && setSelectedBookingId(null)}
        bookingId={selectedBookingId}
        onNavigateToModule={onNavigateToModule}
      />

      {profileCustomerId && (() => {
        const customer = customers.find((c) => c.id === profileCustomerId);
        if (!customer) return null;
        const customerBookings = bookings.filter((b) => b.customer_id === profileCustomerId);
        return (
          <CustomerProfileDialog
            open={!!profileCustomerId}
            onOpenChange={(open) => !open && setProfileCustomerId(null)}
            customer={customer}
            bookings={customerBookings}
          />
        );
      })()}

      {/* Split View Container */}
      <div className="flex flex-col lg:flex-row gap-4">
        {/* Calendar Section */}
        <motion.div 
          layout
          className={showDesktopPanel ? 'lg:w-[60%]' : 'w-full'}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
        >
          <Card variant="flat" className="p-3 sm:p-5" role="region" aria-label="Booking calendar">
            {/* Row 1: Nav + view toggle + actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-1 sm:gap-2">
                <Button variant="ghost" size="icon" className={ICON_BUTTON} onClick={navigatePrev} aria-label={viewMode === 'month' ? 'Previous month' : 'Previous week'}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <motion.h2 
                  key={viewMode === 'month' ? format(currentDate, 'MMMM yyyy') : `week-${format(weekStart, 'MMM d')}`}
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-base sm:text-xl font-bold min-w-[128px] sm:min-w-[180px] text-center" 
                  aria-live="polite"
                >
                  {viewMode === 'month' 
                    ? format(currentDate, 'MMMM yyyy')
                    : `${format(weekStart, 'MMM d')} – ${format(addDays(weekStart, 6), 'MMM d, yyyy')}`
                  }
                </motion.h2>
                <Button variant="ghost" size="icon" className={ICON_BUTTON} onClick={navigateNext} aria-label={viewMode === 'month' ? 'Next month' : 'Next week'}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
                {!isCurrentMonth && (
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="h-10 lg:h-7 px-3 lg:px-2.5 text-xs font-medium rounded-full"
                    onClick={goToToday}
                  >
                    Today
                  </Button>
                )}
              </div>

              {/* On phones this group drops to its own line: the view switch and one Filters button. */}
              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <ToggleGroup type="single" value={viewMode} onValueChange={(v) => v && setViewMode(v as 'month' | 'week')}>
                  <ToggleGroupItem value="month" aria-label="Month view" className={`${ICON_BUTTON} p-0`}>
                    <LayoutGrid className="h-4 w-4" />
                  </ToggleGroupItem>
                  <ToggleGroupItem value="week" aria-label="Week view" className={`${ICON_BUTTON} p-0`}>
                    <List className="h-4 w-4" />
                  </ToggleGroupItem>
                </ToggleGroup>
                <Button
                  type="button"
                  variant="outline"
                  className="ml-auto h-10 sm:hidden"
                  onClick={() => setPhoneFiltersOpen((open) => !open)}
                  aria-expanded={phoneFiltersOpen}
                  aria-controls="calendar-filters"
                >
                  <Filter className="h-4 w-4 mr-1.5" aria-hidden="true" />
                  Filters
                  {activeFilterCount > 0 && (
                    <span className="ml-1.5 tabular-nums text-primary-text">{activeFilterCount}</span>
                  )}
                </Button>
                <Button variant="ghost" size="icon" className={`${ICON_BUTTON} hidden sm:inline-flex flex-shrink-0`} onClick={handleExportCalendar} title="Export .ics" aria-label="Export calendar (.ics)">
                  <Download className="h-4 w-4" />
                </Button>
                <div className="hidden sm:block">{vehicleSelect}</div>
              </div>
            </div>

            <div id="calendar-filters" className={cn(phoneFiltersOpen ? 'block' : 'hidden', 'sm:block')}>
            {/* Phone only: the car filter, inside the Filters panel. */}
            <div className="mb-3 sm:hidden">{vehicleSelect}</div>

            {/* Row 2: Search bar */}
            <div className="flex items-center gap-2 mb-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search customer, vehicle..."
                  aria-label="Search bookings by customer or vehicle"
                  className="h-10 lg:h-8 pl-8 text-base md:text-sm"
                />
                {searchQuery && (
                  <Button variant="ghost" size="icon" className="absolute right-0 lg:right-1 top-1/2 -translate-y-1/2 h-10 w-10 lg:h-6 lg:w-6" onClick={() => setSearchQuery('')} aria-label="Clear search">
                    <X className="h-3 w-3" />
                  </Button>
                )}
              </div>
              {(isSearchActive || isFilterActive) && (
                <span className="text-xs text-muted-foreground whitespace-nowrap tabular-nums" aria-live="polite">
                  {liveFilteredCount} of {liveTotalCount} bookings
                </span>
              )}
            </div>

            {/* Row 3: Status filter chips */}
            <div className="flex flex-wrap items-center gap-1.5 mb-3">
              <button
                type="button"
                onClick={() => toggleStatusFilter('pending')}
                aria-pressed={statusFilters.has('pending')}
                className={`${FILTER_CHIP} ${
                  statusFilters.has('pending')
                    ? 'bg-warning/20 text-warning-text border-warning/40'
                    : 'bg-muted/30 text-muted-foreground border-border hover:bg-warning/10 hover:text-warning-text hover:border-warning/30'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-warning" />
                Pending
                {filterCounts.pending > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-background text-xs font-semibold leading-none tabular-nums">{filterCounts.pending}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => toggleStatusFilter('confirmed')}
                aria-pressed={statusFilters.has('confirmed')}
                className={`${FILTER_CHIP} ${
                  statusFilters.has('confirmed')
                    ? 'bg-success/20 text-success-text border-success/40'
                    : 'bg-muted/30 text-muted-foreground border-border hover:bg-success/10 hover:text-success-text hover:border-success/30'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-success" />
                Confirmed
                {filterCounts.confirmed > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-background text-xs font-semibold leading-none tabular-nums">{filterCounts.confirmed}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => toggleStatusFilter('conflicts')}
                aria-pressed={statusFilters.has('conflicts')}
                className={`${FILTER_CHIP} ${
                  statusFilters.has('conflicts')
                    ? 'bg-destructive/20 text-destructive-text border-destructive/40'
                    : 'bg-muted/30 text-muted-foreground border-border hover:bg-destructive/10 hover:text-destructive-text hover:border-destructive/30'
                }`}
              >
                <AlertTriangle className="h-3 w-3" />
                Overlapping
                {filterCounts.conflicts > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-background text-xs font-semibold leading-none tabular-nums">{filterCounts.conflicts}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => toggleStatusFilter('returns')}
                aria-pressed={statusFilters.has('returns')}
                className={`${FILTER_CHIP} ${
                  statusFilters.has('returns')
                    ? 'bg-primary/20 text-primary border-primary/40'
                    : 'bg-muted/30 text-muted-foreground border-border hover:bg-primary/10 hover:text-primary hover:border-primary/30'
                }`}
              >
                <Clock className="h-3 w-3" />
                Returns soon
                {filterCounts.returns > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-background text-xs font-semibold leading-none tabular-nums">{filterCounts.returns}</span>
                )}
              </button>
              {/* Off by default. Only offered when the view holds a cancelled booking, or while it is on. */}
              {(cancelledInView > 0 || showCancelled) && (
                <button
                  type="button"
                  onClick={() => setShowCancelled((v) => !v)}
                  aria-pressed={showCancelled}
                  className={`${FILTER_CHIP} ${
                    showCancelled
                      ? 'bg-muted text-foreground border-border'
                      : 'bg-muted/30 text-muted-foreground border-border hover:bg-muted hover:text-foreground'
                  }`}
                >
                  Show cancelled
                  {cancelledInView > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-background text-xs font-semibold leading-none tabular-nums">{cancelledInView}</span>
                  )}
                </button>
              )}
              {isFilterActive && (
                <button
                  type="button"
                  onClick={() => setStatusFilters(new Set())}
                  className="inline-flex items-center gap-1 px-3 lg:px-2 min-h-[40px] lg:min-h-0 lg:py-1 rounded-full text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>
            {/* Phone only: export is a desk job, so it waits in the Filters panel. */}
            <Button type="button" variant="ghost" className="mb-3 h-10 px-2 sm:hidden" onClick={handleExportCalendar}>
              <Download className="h-4 w-4 mr-1.5" aria-hidden="true" />
              Export calendar (.ics)
            </Button>
            </div>

            {/* Row 4: Month summary. Plain figures; only the overlap warning carries colour. */}
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-4 text-xs text-muted-foreground tabular-nums">
              <span>
                <span className="font-medium text-foreground">{monthStats.totalBookings}</span>{' '}
                {monthStats.totalBookings === 1 ? 'booking' : 'bookings'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-foreground">{formatCurrency(monthStats.totalRevenue)}</span>
              <span aria-hidden="true">·</span>
              <span>
                <span className="font-medium text-foreground">{monthStats.activeVehicles}</span>{' '}
                {monthStats.activeVehicles === 1 ? 'vehicle' : 'vehicles'}
              </span>
              {showCancelled && monthStats.cancelledCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {monthStats.cancelledCount} cancelled shown, not counted
                  </span>
                </>
              )}
              {monthStats.conflictDays > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-medium text-destructive-text">
                    <AlertTriangle className="h-3 w-3" aria-hidden />
                    {monthStats.conflictDays} {monthStats.conflictDays === 1 ? 'day with an overlap' : 'days with an overlap'}
                  </span>
                </>
              )}
            </p>

            {viewMode === 'month' ? (
              <>
                {/* Calendar Grid */}
                <motion.div 
                  layout
                  className="grid grid-cols-7 border-t border-l border-border/40 rounded-lg overflow-hidden" 
                  role="grid" 
                  aria-label="Calendar grid"
                  drag={isMobile ? "x" : false}
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={0.1}
                  onDragEnd={(_, info) => {
                    if (info.offset.x > 80) navigatePrev();
                    else if (info.offset.x < -80) navigateNext();
                  }}
                >
                  {/* A grid of rows for assistive technology: the weekday names are the column headers and each
                      week is a row. The rows draw no box (display: contents), so the cells stay on the seven columns. */}
                  <div role="row" className="contents">
                    {dayHeaders.map((day, i) => (
                      <div key={i} role="columnheader" aria-label={WEEKDAY_NAMES[i]} className="text-center font-medium text-xs text-muted-foreground py-1.5 sm:py-2 border-r border-b border-border/40 bg-muted/20">
                        {day}
                      </div>
                    ))}
                  </div>
                  {(() => {
                  // Empty cells before day 1 and after the last day, so the first and the last week are full rows
                  // of seven with the same edges (the grid draws only its top and left; each cell its right and bottom).
                  const leadingBlanks = monthStart.getDay();
                  const trailingBlanks = (7 - ((leadingBlanks + daysInMonth.length) % 7)) % 7;
                  const blank = (key: string) => <div key={key} role="gridcell" className="border-r border-b border-border/40" />;
                  const cells = [
                  ...Array.from({ length: leadingBlanks }, (_, i) => blank(`empty-${i}`)),
                  ...daysInMonth.map((day, dayIndex) => {
                    // Live bookings first; cancelled ones (only present with "Show cancelled") follow,
                    // struck through, and never add to the day's count or its tint.
                    const allDayBookings = getBookingsForDay(day);
                    const liveDayBookings = allDayBookings.filter(isLiveCalendarBooking);
                    const dayBookings = [...liveDayBookings, ...allDayBookings.filter((b) => !isLiveCalendarBooking(b))];
                    const bookingsCount = liveDayBookings.length;
                    const shownCount = dayBookings.length;
                    const hasConflict = hasConflicts(day);
                    const isSelected = selectedDate && isSameDay(day, selectedDate);
                    const isToday = isSameDay(day, new Date());

                    // One tint, one meaning (and it is in the legend): a busy day.
                    const getDensityClass = () =>
                      isBusyCalendarDay(bookingsCount) ? 'bg-primary/10 hover:bg-primary/15' : 'hover:bg-muted/30';

                    return (
                      <div 
                        key={day.toISOString()} 
                        data-calendar-day 
                        role="gridcell" 
                        tabIndex={dayIndex === focusedDateIndex ? 0 : -1}
                        onClick={() => handleDayClick(day)} 
                        onKeyDown={(e) => handleKeyDown(e, dayIndex, day)}
                        aria-selected={isSelected}
                        className={`relative p-1 sm:p-1.5 min-h-[56px] sm:min-h-[72px] lg:min-h-[84px] border-r border-b border-border/40 cursor-pointer transition-colors
                          ${isSelected 
                            ? 'bg-primary/10 ring-2 ring-inset ring-primary' 
                            : `${getDensityClass()}`}
                          ${hasConflict && !isSelected ? `bg-destructive/5 ${statusFilters.has('conflicts') ? 'ring-2 ring-inset ring-destructive/50' : ''}` : ''}
                          focus:outline-none focus:ring-2 focus:ring-primary focus:ring-inset`}
                      >
                        {/* Today is marked once: the filled circle the legend names. */}
                        <div className="flex items-center justify-between mb-0.5">
                          {isToday ? (
                            <span className="inline-flex items-center justify-center w-6 h-6 lg:w-7 lg:h-7 rounded-full bg-primary text-primary-foreground text-xs sm:text-sm font-bold tabular-nums">
                              {format(day, 'd')}
                            </span>
                          ) : (
                            <span className={`text-xs sm:text-sm font-semibold tabular-nums ${isSelected ? 'text-primary' : ''}`}>
                              {format(day, 'd')}
                            </span>
                          )}
                          {hasConflict && (
                            <AlertTriangle aria-label="Overlapping bookings" className="h-3 w-3 flex-shrink-0 text-destructive-text" />
                          )}
                          {bookingsCount > 0 && !isMobile && (
                            <span className="text-xs font-medium px-1 rounded-full tabular-nums bg-muted text-muted-foreground">
                              {bookingsCount}
                            </span>
                          )}
                        </div>
                        
                        {isMobile && bookingsCount > 0 && (
                          <div className="flex items-center gap-0.5 mt-0.5">
                            {liveDayBookings.slice(0, 3).map(b => (
                              <div 
                                key={b.id} 
                                className="w-1.5 h-1.5 rounded-full" 
                                style={{ backgroundColor: (b.vehicle_id && vehicleColors[b.vehicle_id]) || '#888' }} 
                              />
                            ))}
                            {bookingsCount > 3 && (
                              <span className="text-xs leading-none text-muted-foreground tabular-nums">
                                +{bookingsCount - 3}
                              </span>
                            )}
                          </div>
                        )}

                        {!isMobile && shownCount > 0 && (
                          <div className="space-y-0.5 mt-0.5">
                            {dayBookings.slice(0, 2).map((booking) => {
                              const vehicle = vehicles.find(v => v.id === booking.vehicle_id);
                              const isCancelled = !isLiveCalendarBooking(booking);
                              const vehicleColor = isCancelled
                                ? 'hsl(var(--muted-foreground))'
                                : booking.vehicle_id ? vehicleColors[booking.vehicle_id] : undefined;
                              const customerFirst = booking.customer_name?.split(' ')[0] || '';
                              const vehicleModel = vehicle?.model || vehicle?.name?.split(' ').slice(-1)[0] || booking.vehicle_name?.split(' ').slice(-1)[0] || '';
                              const pillText = customerFirst && vehicleModel 
                                ? `${customerFirst} - ${vehicleModel}` 
                                : customerFirst || vehicleModel || 'Booking';
                              
                              return (
                                <HoverCard key={booking.id} openDelay={300} closeDelay={100}>
                                  <HoverCardTrigger asChild>
                                    <div 
                                      className={`flex items-center gap-1 text-xs px-1 py-0.5 rounded bg-background/70 cursor-pointer transition-colors hover:bg-background leading-tight ${isCancelled ? CANCELLED_TEXT : 'text-foreground'}`}
                                      title={isCancelled ? getBookingStatusLabel(booking.status) : undefined}
                                      onClick={(e) => { e.stopPropagation(); handleBookingClick(booking.id); }}
                                    >
                                      {/* The car's colour is a dot, not a stripe down one side of the chip. */}
                                      <span className="h-1.5 w-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: vehicleColor || '#888' }} aria-hidden="true" />
                                      <span className="truncate">{pillText}</span>
                                    </div>
                                  </HoverCardTrigger>
                                  <HoverCardContent side="right" align="start" className="p-4 z-50 bg-popover border border-border shadow-lg"
                                    onClick={(e) => e.stopPropagation()}>
                                    <BookingPreviewCard 
                                      booking={booking} vehicle={vehicle}
                                      onViewDetails={() => handleBookingClick(booking.id)}
                                      onCustomerClick={openCustomerProfile}
                                    />
                                  </HoverCardContent>
                                </HoverCard>
                              );
                            })}
                            {shownCount > 2 && (
                              <div className="text-xs text-center text-muted-foreground tabular-nums">
                                +{shownCount - 2} more
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  }),
                  ...Array.from({ length: trailingBlanks }, (_, i) => blank(`trailing-${i}`)),
                  ];
                  return Array.from({ length: cells.length / 7 }, (_, week) => (
                    <div key={`week-${week}`} role="row" className="contents">
                      {cells.slice(week * 7, week * 7 + 7)}
                    </div>
                  ));
                  })()}
                </motion.div>

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-3 pt-3 border-t text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-primary text-primary-foreground text-[10px] font-bold" aria-hidden="true">1</span>
                    <span className="text-muted-foreground">Today</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="w-3.5 h-3.5 rounded bg-primary/10 ring-2 ring-inset ring-primary" />
                    <span className="text-muted-foreground">Selected</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="w-3.5 h-3.5 rounded border border-primary/30 bg-primary/10" />
                    <span className="text-muted-foreground">{CALENDAR_BUSY_DAY}+ bookings</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <AlertTriangle className="h-3 w-3 text-destructive-text" />
                    <span className="text-muted-foreground">Overlapping bookings</span>
                  </div>
                </div>
              </>
            ) : (
              /* Week View — 7-day vertical list */
              <div className="space-y-3">
                {weekDays.map((day) => {
                  const dayBookings = getBookingsForDay(day);
                  const dayLive = calendarSummary(dayBookings);
                  const isToday = isSameDay(day, new Date());
                  
                  return (
                    // Today is marked once, by the "Today" badge; the day's box looks like the others.
                    <div key={day.toISOString()} className="rounded-xl border border-border/60 overflow-hidden">
                      <div className="flex items-center justify-between px-4 py-2.5 bg-muted/20">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">
                            {format(day, 'EEEE')}
                          </span>
                          <span className="text-xs text-muted-foreground">{format(day, 'MMM d')}</span>
                          {isToday && <Badge variant="default" className="text-xs h-5 px-1.5">Today</Badge>}
                        </div>
                        <div className="flex items-center gap-2 text-xs tabular-nums">
                          <span className="font-medium">{dayLive.totalBookings} booking{dayLive.totalBookings !== 1 ? 's' : ''}</span>
                          {dayLive.totalBookings > 0 && (
                            <span className="font-semibold tabular-nums">
                              {formatCurrency(dayLive.totalRevenue)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div>
                        {dayBookings.length === 0 ? (
                          <p className="text-xs text-muted-foreground text-center py-4">No bookings</p>
                        ) : (
                          <div className="divide-y divide-border/60">
                            {dayBookings.map((booking) => {
                              const vehicle = vehicles.find(v => v.id === booking.vehicle_id);
                              const isCancelled = !isLiveCalendarBooking(booking);
                              const vehicleColor = isCancelled
                                ? 'hsl(var(--muted-foreground))'
                                : booking.vehicle_id ? vehicleColors[booking.vehicle_id] : undefined;
                              const vehicleImage = vehicle ? resolveVehicleImage(vehicle, allowStockImages) : null;

                              return (
                                <div
                                  key={booking.id}
                                  onClick={() => handleBookingClick(booking.id)}
                                  role="button"
                                  tabIndex={0}
                                  aria-label={`Open booking: ${vehicle?.name || booking.vehicle_name || 'Unknown'}, ${booking.customer_name}`}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      handleBookingClick(booking.id);
                                    }
                                  }}
                                  className="relative px-4 py-3 cursor-pointer transition-colors hover:bg-muted/40 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                                >
                                  <div className="relative flex items-start justify-between gap-3">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      {vehicleImage && (
                                        <div className="w-9 h-9 rounded-lg overflow-hidden flex-shrink-0">
                                          <img src={vehicleImage} alt={vehicle?.name} className="w-full h-full object-cover" />
                                        </div>
                                      )}
                                      <div className="min-w-0">
                                        <p className={`row-title text-sm group-hover:text-primary-text transition-colors truncate ${isCancelled ? CANCELLED_TEXT : ''}`}>
                                          <span className="inline-block h-2 w-2 rounded-full mr-1.5 align-middle" style={{ backgroundColor: vehicleColor || '#888' }} aria-hidden="true" />
                                          {vehicle?.name || booking.vehicle_name || 'Unknown'}
                                        </p>
                                        <p className="text-xs text-muted-foreground truncate">{booking.customer_name}</p>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2 flex-shrink-0">
                                      <span className={`font-semibold text-sm tabular-nums ${isCancelled ? CANCELLED_TEXT : ''}`}>{formatCurrency(Number(booking.total_value))}</span>
                                      <Badge variant="outline" className={`text-xs ${getBookingStatusBadgeClass(booking.status)}`}>{getBookingStatusLabel(booking.status)}</Badge>
                                    </div>
                                  </div>
                                  <div className="relative flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                                    <div className="flex items-center gap-1">
                                      <Clock className="h-3 w-3" />
                                      {format(new Date(booking.start_date), 'h:mm a')} – {format(new Date(booking.end_date), 'h:mm a')}
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <MapPin className="h-3 w-3" />
                                      <span className="truncate max-w-[150px]">{booking.pickup_location}</span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </motion.div>

        {/* Desktop Day Details Panel */}
        <AnimatePresence mode="wait">
          {showDesktopPanel && selectedDate && (
            <motion.div
              key="day-panel"
              initial={{ opacity: 0, x: 40, width: 0 }}
              animate={{ opacity: 1, x: 0, width: 'auto' }}
              exit={{ opacity: 0, x: 40, width: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="lg:w-[40%]"
            >
              <Card variant="flat" className="p-4 sm:p-5 h-full">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold">{format(selectedDate, 'EEEE')}</h3>
                    <p className="text-xs text-muted-foreground">{format(selectedDate, 'MMMM d, yyyy')}</p>
                  </div>
                  <Button variant="ghost" size="icon" onClick={clearSelection} className={ICON_BUTTON} aria-label="Close day details">
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                <ScrollArea className="h-[calc(100vh-320px)] min-h-0">
                  <DayDetailContent
                    selectedDate={selectedDate}
                    selectedDayBookings={selectedDayBookings}
                    vehicles={vehicles}
                    vehicleColors={vehicleColors}
                    onBookingClick={handleBookingClick}
                    goToCustomerProfile={openCustomerProfile}
                  />
                </ScrollArea>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mobile/Tablet Bottom Sheet */}
      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent className="flex flex-col max-h-[85vh]">
          <DrawerHeader className="pb-2 flex-shrink-0">
            <DrawerTitle>
              {selectedDate ? format(selectedDate, 'EEEE, MMMM d') : 'Day details'}
            </DrawerTitle>
            <DrawerDescription>
              {selectedDayLiveCount} booking{selectedDayLiveCount !== 1 ? 's' : ''} on this date
            </DrawerDescription>
          </DrawerHeader>
          <ScrollArea className="flex-1 min-h-0 px-4 pb-6">
            {selectedDate && (
              <DayDetailContent
                selectedDate={selectedDate}
                selectedDayBookings={selectedDayBookings}
                vehicles={vehicles}
                vehicleColors={vehicleColors}
                onBookingClick={handleBookingClick}
                goToCustomerProfile={openCustomerProfile}
              />
            )}
          </ScrollArea>
        </DrawerContent>
      </Drawer>
    </>
  );
};

// Static helper to avoid closure issues in useMemo
function getBookingsForDayStatic(filteredBookings: Booking[], day: Date): Booking[] {
  const dayStart = startOfDay(day);
  return filteredBookings.filter(booking => {
    const bookingStart = startOfDay(new Date(booking.start_date));
    const bookingEnd = startOfDay(new Date(booking.end_date));
    return dayStart >= bookingStart && dayStart <= bookingEnd;
  });
}
