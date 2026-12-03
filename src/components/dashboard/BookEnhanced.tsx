import { useState, useMemo, useEffect, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TabsContent } from "@/components/ui/tabs";
import { ModuleTabs } from "@/components/common/ModuleTabs";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { useModuleNavigation } from "@/hooks/useModuleNavigation";
import { useSearchParams, useNavigate } from "react-router-dom";
import { NewBookingDialog } from "@/components/dialogs/NewBookingDialog";
import { LogPastBookingDialog } from "@/components/dialogs/LogPastBookingDialog";
import { ImportWizard } from "@/components/import/ImportWizard";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { EnhancedBookingDialog } from "@/components/dialogs/EnhancedBookingDialog";
import { BookingCalendar } from "@/components/dashboard/BookingCalendar";
import { PaymentTracker } from "@/components/dashboard/PaymentTracker";
import { VehicleImageDialog } from "@/components/dialogs/VehicleImageDialog";
import { AskRariQuickAction } from "@/components/common/AskRariQuickAction";
import { LocationBadge } from "@/components/common/LocationBadge";
import { DataHealthBadge } from "@/components/common/DataHealthBadge";
import { TabBodySkeleton } from "@/components/dashboard/TabBodySkeleton";
import { KpiRail, type KpiRailItem } from "@/components/common/KpiRail";
import { ModuleHeader } from "@/components/dashboard/ModuleHeader";
import { VehicleThumbnail } from "@/components/common/VehicleThumbnail";
import { UpcomingBookingsCard } from "@/components/dashboard/UpcomingBookingsCard";
import { PreviousBookingsCard } from "@/components/dashboard/PreviousBookingsCard";
import { useMoney } from "@/hooks/useMoney";
import { isPaidOrCaptured } from "@/lib/bookingPaymentState";
import { isLateReturn, NEVER_PICKED_UP_VIEW, SCHEDULE_GROUP_LABEL, todaysSchedule, type ScheduleGroup, type ScheduleRow } from "@/lib/todaysBookings";
import { bookingVehicleName } from "@/lib/vehicleDisplayName";
import { fleetStatusCounts, neverPickedUpAt } from "@/lib/fleetMetrics";
import { InlineList } from "@/components/common/InlineList";
import { ShowMoreRow } from "@/components/dashboard/ShowMoreRow";
import { showMoreSlice, SHOW_MORE_STEP } from "@/lib/showMore";
import { getBookingStatusBadgeClass, getBookingStatusLabel } from "@/lib/bookingStatus";
import { describeFunctionError } from "@/lib/functionError";
import { describeError } from "@/lib/describeError";
import { 
  Calendar as CalendarIcon, 
  Car,
  Plus,
  Receipt,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  History,
  Upload
} from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tables } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { format } from "date-fns";
import { pendingApprovalsStartOpen } from "@/lib/pendingApprovals";

type Booking = Tables<"bookings">;

// Compact collapsible pending approvals bar
const PendingApprovalsBar = ({
  pendingBookings,
  getVehicleDisplay,
  formatDate,
  goToCustomerProfile,
  onView,
  onDecline,
  onApprove,
}: {
  pendingBookings: Booking[];
  getVehicleDisplay: (booking: Booking) => string;
  formatDate: (dateString: string) => string;
  goToCustomerProfile: (id: string) => void;
  onView: (booking: Booking) => void;
  onDecline: (id: string) => void;
  onApprove: (id: string) => void;
}) => {
  // A short list opens at once: it is the one thing to act on here, and Home links to it.
  const [isOpen, setIsOpen] = useState(() => pendingApprovalsStartOpen(pendingBookings.length));
  // Five rows, then "Show N more" lists every request: each one has to be reachable from here.
  const [showAll, setShowAll] = useState(false);
  const listed = showAll ? pendingBookings : pendingBookings.slice(0, 5);

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <Card variant="flat" className="overflow-hidden border-warning/40">
        {/* A section title like the others on the tab: the h2 holds the button that opens the list. */}
        <h2 className="section-title">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-muted/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-warning-text" />
              <span>Pending approval</span>
              <Badge className="bg-warning/20 text-warning-text border-warning/30 font-sans text-xs tabular-nums">{pendingBookings.length}</Badge>
            </span>
            {isOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
          </button>
        </CollapsibleTrigger>
        </h2>
        <CollapsibleContent>
          <div className="px-4 pb-3">
            <ul className="divide-y divide-border/60 border-t border-border/60">
              {listed.map((booking) => {
                const awaitingId = booking.status === 'pending_documents';
                return (
                // Phone: the renter and the car each get the full width, and the three actions their own
                // line below, so nobody approves a booking they cannot read. From sm they share a line.
                <li
                  key={booking.id}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-x-3"
                >
                  <div className="min-w-0 sm:flex-1">
                    {booking.customer_id ? (
                      <button
                        type="button"
                        className="link-hit row-title block max-w-full text-left text-sm break-words sm:truncate hover:text-primary-text transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        onClick={() => booking.customer_id && goToCustomerProfile(booking.customer_id)}
                      >{booking.customer_name}</button>
                    ) : (
                      <p className="row-title text-sm break-words sm:truncate">{booking.customer_name}</p>
                    )}
                    <InlineList
                      className="mt-0.5 text-xs text-muted-foreground"
                      items={[
                        getVehicleDisplay(booking),
                        <span className="whitespace-nowrap tabular-nums">{formatDate(booking.start_date)}</span>,
                        awaitingId && <span className="text-warning-text">Awaiting renter ID</span>,
                      ]}
                    />
                  </div>
                  <div className="flex gap-2 sm:flex-shrink-0">
                    <Button size="sm" variant="ghost" className="h-10 lg:h-9" onClick={() => onView(booking)}>View</Button>
                    <Button size="sm" variant="outline" className="h-10 lg:h-9" onClick={() => onDecline(booking.id)}>Decline</Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-10 lg:h-9 border-primary/40 text-primary-text hover:bg-primary/10 hover:text-primary-text"
                      onClick={() => onApprove(booking.id)}
                      disabled={awaitingId}
                      title={awaitingId ? "Renter must complete ID verification before you can approve" : undefined}
                    >
                      Approve
                    </Button>
                  </div>
                </li>
              );})}
            </ul>
            <ShowMoreRow
              className="border-t border-border/60 pb-1"
              nextStep={pendingBookings.length - listed.length}
              shown={listed.length}
              total={pendingBookings.length}
              noun="pending bookings"
              onShowMore={() => setShowAll(true)}
            />
          </div>
        </CollapsibleContent>
      </Card>

    </Collapsible>
  );
};

/** Today's schedule status: a car past its return time reads "Late return", not "Active". */
const ScheduleBadge = ({ booking, className }: { booking: Booking; className?: string }) =>
  isLateReturn(booking) ? (
    <Badge variant="destructive" className={`flex-shrink-0 ${className ?? ""}`}>Late return</Badge>
  ) : (
    <Badge variant="outline" className={`flex-shrink-0 ${getBookingStatusBadgeClass(booking.status)} ${className ?? ""}`}>
      {getBookingStatusLabel(booking.status)}
    </Badge>
  );

export const BookEnhanced = () => {
  const { money } = useMoney();
  const { bookings, vehicles, customers, createBooking, updateBookingStatus, loading } = useLocationFilteredFleet();
  const { goToBookingDetails, goToVehicleDetails, goToCustomerProfile, goToPayments } = useModuleNavigation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showNewBooking, setShowNewBooking] = useState(false);
  const [showLogPastBooking, setShowLogPastBooking] = useState(false);
  const [showImportBookings, setShowImportBookings] = useState(false);
  const [showBookingDetails, setShowBookingDetails] = useState(false);
  const [activeTab, setActiveTab] = useState<string | undefined>(undefined);
  const [focusPaymentBookingId, setFocusPaymentBookingId] = useState<string | null>(null);
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [cancellingBookingId, setCancellingBookingId] = useState<string | null>(null);
  const [showVehicleImage, setShowVehicleImage] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<{
    name: string;
    make: string;
    model: string;
    year: number;
    status: string;
    dailyRate: number;
    utilization?: number;
    revenue?: number;
    returnDate?: string;
    maintenanceAlerts?: Array<{
      type: string;
      description: string;
      severity: 'low' | 'medium' | 'high';
    }>;
  } | null>(null);

  const navigate = useNavigate();

  // Handle tab and customerId URL parameters
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (!tab) return;

    // Legacy tabs moved to their own modules — redirect preserving other params.
    if (tab === 'crm' || tab === 'customers') {
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('tab');
      const qs = newParams.toString();
      navigate(qs ? `/dashboard/customers?${qs}` : '/dashboard/customers', { replace: true });
      return;
    }
    if (tab === 'inspections') {
      const newParams = new URLSearchParams(searchParams);
      const qs = newParams.toString();
      navigate(qs ? `/dashboard/fleet?${qs}` : '/dashboard/fleet?tab=inspections', { replace: true });
      return;
    }

    // The tab stays in the address (the tab bar keeps it there), so refresh, Back and shared links land on it.
    setActiveTab(tab);
  }, [searchParams, navigate]);

  // Payments deep-link: focus a booking inside the Payments tab instead of
  // re-opening the booking card the operator just came from.
  useEffect(() => {
    const paymentBookingId = searchParams.get('paymentBookingId');
    if (!paymentBookingId) return;
    setActiveTab('payments');
    setFocusPaymentBookingId(paymentBookingId);
    const newParams = new URLSearchParams(searchParams);
    newParams.delete('paymentBookingId');
    setSearchParams(newParams, { replace: true });
  }, [searchParams, setSearchParams]);

  // Handle bookingId URL parameter to auto-open booking details
  useEffect(() => {
    const bookingId = searchParams.get('bookingId');
    // Never auto-open the card when we're deep-linking into payments.
    if (searchParams.get('paymentBookingId') || searchParams.get('tab') === 'payments') return;
    if (bookingId && bookings.length > 0 && !loading) {
      const booking = bookings.find(b => b.id === bookingId);
      if (booking) {
        setSelectedBooking(booking);
        setShowBookingDetails(true);
        const newParams = new URLSearchParams(searchParams);
        newParams.delete('bookingId');
        setSearchParams(newParams, { replace: true });
      }
    }
  }, [searchParams, bookings, loading, setSearchParams]);

  // Deep-link: auto-open new booking dialog from action param
  useEffect(() => {
    const action = searchParams.get('action');
    if (action === 'new') {
      setShowNewBooking(true);
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('action');
      setSearchParams(newParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Show empty state if no bookings
  const hasNoBookings = !loading && bookings.length === 0;

  const handleVehicleClick = (vehicleId: string, returnDate?: string) => {
    const vehicle = vehicles.find(v => v.id === vehicleId);
    
    if (vehicle) {
      setSelectedVehicle({
        name: vehicle.name,
        make: vehicle.make,
        model: vehicle.model,
        year: vehicle.year,
        status: vehicle.status,
        dailyRate: Number(vehicle.current_rate),
        returnDate,
        maintenanceAlerts: [],
      });
      setShowVehicleImage(true);
    }
  };

  // One name per car, as on Home and Fleet: the fleet's name first, an imported booking's stored
  // name second (src/lib/vehicleDisplayName.ts).
  const getVehicleDisplay = (booking: Booking) => bookingVehicleName(booking, vehicles);

  // Find next confirmed booking starting from now (sorted by start_date)
  const nextBooking = useMemo(() => {
    const now = new Date();
    return bookings
      .filter(b => b.status === 'confirmed' && new Date(b.start_date) >= now)
      .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime())[0] || null;
  }, [bookings]);

  // Pending bookings for approval: direct-booking 'pending', marketplace
  // 'requested' (ID verified, awaiting operator approval), and marketplace
  // 'pending_documents' (visible so operator can see the pipeline, but not
  // approvable until renter completes ID verification).
  const pendingBookings = useMemo(() => {
    return bookings.filter(b =>
      b.status === 'pending' ||
      b.status === 'requested' ||
      b.status === 'pending_documents'
    );
  }, [bookings]);


  // Today = a pickup or return today, a late return, or a rental that is out right now; cancelled,
  // declined, refunded and lapsed bookings are left out (src/lib/todaysBookings). Ordered as a schedule:
  // today's pickups and returns by time, then late returns, then the other cars out. Five rows, then
  // "Show N more" lists the rest.
  const allTodayBookings = useMemo(() => todaysSchedule(bookings), [bookings]);
  const [showAllToday, setShowAllToday] = useState(false);
  const todayBookings = showAllToday ? allTodayBookings : allTodayBookings.slice(0, 5);
  const showScheduleGroupNames = new Set(allTodayBookings.map((r) => r.group)).size > 1;
  const scheduleGroups = todayBookings.reduce<Array<{ group: ScheduleGroup; rows: ScheduleRow<Booking>[] }>>(
    (groups, row) => {
      const last = groups[groups.length - 1];
      if (last && last.group === row.group) last.rows.push(row);
      else groups.push({ group: row.group, rows: [row] });
      return groups;
    },
    [],
  );

  // Cars out: on rent plus late returns, the same split as Home and Pulse (src/lib/fleetMetrics).
  const todayStats = useMemo(() => {
    const counts = fleetStatusCounts(vehicles, bookings, new Date());
    return { activeRentals: counts.out, late: counts.late, todayBookingCount: allTodayBookings.length };
  }, [vehicles, bookings, allTodayBookings]);

  // Home's "N bookings never picked up" opens this page with ?view=never-picked-up: the bookings to
  // close or cancel (confirmed, dates passed, no check-out), by the same rule as Home and Pulse.
  const showNeedsClosing = searchParams.get('view') === NEVER_PICKED_UP_VIEW;
  const needsClosing = useMemo(
    () => (showNeedsClosing ? neverPickedUpAt(bookings, new Date()) : []),
    [showNeedsClosing, bookings],
  );
  const [needsClosingCount, setNeedsClosingCount] = useState(SHOW_MORE_STEP);
  const needsClosingPage = showMoreSlice(needsClosing, needsClosingCount);
  const closeNeedsClosing = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    setSearchParams(next, { replace: true });
  };
  useEffect(() => {
    if (showNeedsClosing) setActiveTab('overview');
  }, [showNeedsClosing]);

  const handleViewDetails = (booking: Booking) => {
    goToBookingDetails(booking.id);
  };

  // "Mar 4, 2026" and "2:30 PM": the same forms as every other list in the module.
  const formatDate = (dateString: string) => format(new Date(dateString), 'MMM d, yyyy');
  const formatTime = (dateString: string) => format(new Date(dateString), 'h:mm a');

  // The summary rail: three figures, the third being the next pickup (it opens that booking).
  const overviewKpis: KpiRailItem[] = [
    {
      key: "active-rentals",
      label: "Active rentals",
      value: todayStats.activeRentals,
      hint: todayStats.late > 0 ? `${todayStats.late} late` : undefined,
      tone: todayStats.late > 0 ? "danger" : "default",
    },
    { key: "today-bookings", label: "Today's bookings", value: todayStats.todayBookingCount },
    nextBooking
      ? {
          key: "next-pickup",
          label: "Next pickup",
          value: format(new Date(nextBooking.start_date), 'MMM d'),
          hint: [formatTime(nextBooking.start_date), getVehicleDisplay(nextBooking), nextBooking.customer_name]
            .filter(Boolean)
            .join(' · '),
          onClick: () => { setSelectedBooking(nextBooking); setShowBookingDetails(true); },
          actionLabel: `Open the next pickup: ${getVehicleDisplay(nextBooking)} for ${nextBooking.customer_name}`,
        }
      : { key: "next-pickup", label: "Next pickup", value: "—", hint: "No upcoming pickups" },
  ];

  return (
    <>
      {selectedVehicle && (
        <VehicleImageDialog
          open={showVehicleImage}
          onOpenChange={setShowVehicleImage}
          vehicleName={selectedVehicle.name}
          vehicleDetails={selectedVehicle}
        />
      )}

      <NewBookingDialog
        open={showNewBooking}
        onOpenChange={setShowNewBooking}
        vehicles={vehicles}
        onSubmit={createBooking}
      />

      <LogPastBookingDialog
        open={showLogPastBooking}
        onOpenChange={setShowLogPastBooking}
        vehicles={vehicles}
        onSubmit={createBooking}
      />

      <Dialog open={showImportBookings} onOpenChange={setShowImportBookings}>
        <DialogContent className="w-[95vw] max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>Import bookings</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto">
            <ImportWizard
              initialEntityType="bookings"
              onClose={() => setShowImportBookings(false)}
              onComplete={() => setShowImportBookings(false)}
            />
          </div>
        </DialogContent>
      </Dialog>
      
      <EnhancedBookingDialog
        open={showBookingDetails}
        onOpenChange={(open) => {
          setShowBookingDetails(open);
          if (!open) setSelectedBooking(null);
        }}
        bookingId={selectedBooking?.id || null}
        onNavigateToModule={(moduleId, context) => {
          setShowBookingDetails(false);
          setSelectedBooking(null);
          
          if (moduleId === 'motoriq' && context?.vehicleId) {
            goToVehicleDetails(context.vehicleId);
          } else if ((moduleId === 'book' || moduleId === 'core') && context?.customerId) {
            goToCustomerProfile(context.customerId);
          } else if (moduleId === 'pulse' && context?.bookingId) {
            goToPayments(context.bookingId);
          }
        }}
      />

      {/* One page header above the tabs: the title and the module's single primary action,
          the same on Overview, Calendar and Payments. */}
      <ModuleHeader title="Bookings" className="mb-3 sm:mb-4">
        <div className="flex items-stretch">
          <Button
            onClick={() => setShowNewBooking(true)}
            size="default"
            className="text-xs sm:text-sm rounded-r-none"
            data-testid="new-booking-button"
          >
            <Plus className="h-5 w-5 mr-2" />
            New booking
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="default"
                aria-label="More booking actions"
                className="rounded-l-none border-l border-primary-foreground/20 w-10 px-0 lg:w-auto lg:px-2"
                data-testid="booking-actions-menu"
              >
                <ChevronDown className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="z-[60] w-56 bg-popover">
              <DropdownMenuItem onClick={() => setShowLogPastBooking(true)} data-testid="log-past-booking-action">
                <History className="h-4 w-4 mr-2" />
                Log past booking
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setShowImportBookings(true)} data-testid="import-bookings-action">
                <Upload className="h-4 w-4 mr-2" />
                Import bookings
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </ModuleHeader>

      <ModuleTabs
        tabs={[
          // Full words on phones too: "Home" clashed with the bottom-bar Home, and three fit at 360 px.
          { id: "overview", label: "Overview", shortLabel: "Overview", icon: Car },
          { id: "calendar", label: "Calendar", shortLabel: "Calendar", icon: CalendarIcon },
          { id: "payments", label: "Payments", shortLabel: "Payments", icon: Receipt },
        ]}
        defaultValue="overview"
        value={activeTab}
        onValueChange={(val) => setActiveTab(val)}
        data-tour="book-tabs"
      >
        <TabsContent value="overview" className="space-y-4 sm:space-y-6">
        {/* While the bookings load, the header and the tab bar above are already drawn; the body is the
            shared skeleton in the shape of the summary row and the list. */}
        {loading ? <TabBodySkeleton figures={3} label="Loading bookings" /> : (<>
        {showNeedsClosing && (
          <Card variant="flat" className="overflow-hidden" aria-labelledby="needs-closing-heading">
            <div className="flex items-start justify-between gap-3 p-4 pb-2">
              <div className="min-w-0">
                <h2 id="needs-closing-heading" className="section-title">
                  Needs closing{' '}
                  <span className="font-normal text-muted-foreground tabular-nums">{needsClosing.length}</span>
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Confirmed bookings whose dates have passed with no pickup recorded. Open one to close or cancel it.
                </p>
              </div>
              <Button type="button" variant="ghost" size="sm" className="h-10 lg:h-9 flex-shrink-0" onClick={closeNeedsClosing}>
                Done
              </Button>
            </div>
            {needsClosing.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-muted-foreground">No bookings need closing.</p>
            ) : (
              <>
                <ul className="divide-y divide-border/60 border-t border-border/60">
                  {needsClosingPage.shown.map((booking) => (
                    <li key={booking.id}>
                      <button
                        type="button"
                        className="flex w-full min-h-10 items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                        onClick={() => { setSelectedBooking(booking); setShowBookingDetails(true); }}
                      >
                        <span className="min-w-0">
                          <span className="row-title block text-sm break-words">{getVehicleDisplay(booking)}</span>
                          <InlineList
                            className="mt-0.5 text-xs text-muted-foreground"
                            items={[
                              booking.customer_name,
                              booking.booking_ref,
                              <span className="whitespace-nowrap tabular-nums">
                                {formatDate(booking.start_date)} – {formatDate(booking.end_date)}
                              </span>,
                            ]}
                          />
                        </span>
                        <Badge variant="warning" className="flex-shrink-0">Never picked up</Badge>
                      </button>
                    </li>
                  ))}
                </ul>
                <ShowMoreRow
                  className="border-t border-border/60"
                  nextStep={needsClosingPage.nextStep}
                  shown={needsClosingPage.shown.length}
                  total={needsClosing.length}
                  noun="bookings"
                  onShowMore={() => setNeedsClosingCount((c) => c + SHOW_MORE_STEP)}
                />
              </>
            )}
          </Card>
        )}

        {/* Pending Approvals — compact collapsible bar, hidden when 0 */}
        {pendingBookings.length > 0 && (
          <PendingApprovalsBar
            pendingBookings={pendingBookings}
            getVehicleDisplay={getVehicleDisplay}
            formatDate={formatDate}
            goToCustomerProfile={goToCustomerProfile}
            onView={(booking) => { setSelectedBooking(booking); setShowBookingDetails(true); }}
            onDecline={(id) => setCancellingBookingId(id)}
            onApprove={(id) => updateBookingStatus(id, 'confirmed')}
          />
        )}

        <KpiRail label="Bookings today" items={overviewKpis} />

        {/* Today's schedule, Upcoming and Completed: one flat surface, the three lists separated by
            hairlines and padded alike (they were three boxes, the first with twice the padding). */}
        <Card variant="flat" className="divide-y divide-border/60 overflow-hidden">
        <section className="p-4">
          <div className="flex items-center gap-1 mb-2">
            <h2 className="section-title">Today's schedule</h2>
            {/* The one Rari entry point on this screen. */}
            <AskRariQuickAction
              variant="icon"
              className="h-10 w-10 lg:h-8 lg:w-8"
              prompt="Help me optimize today's booking schedule. Show me any conflicts, suggest better time slots, or identify opportunities for additional bookings."
            />
          </div>

          {todayBookings.length === 0 ? (
            // A quiet day is the common case here: one plain line, not a boxed empty state.
            <p className="py-2 text-sm text-muted-foreground">No pickups today and no cars out on rental right now.</p>
          ) : (
            <>
              <div className="space-y-3">
              {scheduleGroups.map(({ group, rows }) => (
                <div key={group}>
                  {/* Group names only when there is more than one group: "Today", "Late returns", "Out on rental". */}
                  {showScheduleGroupNames && (
                    <h3 className="pb-1 text-xs font-medium text-muted-foreground">{SCHEDULE_GROUP_LABEL[group]}</h3>
                  )}
                  <ul className="divide-y divide-border/60">
                    {rows.map(({ booking, when }) => (
                    <li
                      key={booking.id}
                      className="py-3 first:pt-1 flex items-start gap-3 sm:gap-4"
                    >
                      <VehicleThumbnail
                        vehicleName={getVehicleDisplay(booking)}
                        imageUrl={vehicles.find(v => v.id === booking.vehicle_id)?.image_url}
                        size="avatar"
                        onClick={() => booking.vehicle_id && handleVehicleClick(booking.vehicle_id)}
                        className="flex-shrink-0 mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {/* Only shown when a link is missing: a green tick here read as "confirmed". */}
                            {!(booking.customer_id && booking.vehicle_id) && (
                              <DataHealthBadge hasCustomer={!!booking.customer_id} hasVehicle={!!booking.vehicle_id} size="sm" />
                            )}
                            {/* The picture beside it already opens the car; the name is plain text. */}
                            <p className="row-title min-w-0 text-sm leading-tight">{getVehicleDisplay(booking)}</p>
                          </div>
                          <ScheduleBadge booking={booking} className="sm:hidden" />
                        </div>
                        <button
                          type="button"
                          className="block max-w-full text-left text-sm text-muted-foreground hover:text-primary transition-colors py-2.5 -my-2 lg:py-0 lg:my-0 lg:mt-0.5"
                          aria-label={`Open booking for ${booking.customer_name}`}
                          onClick={() => { setSelectedBooking(booking); setShowBookingDetails(true); }}
                        >{booking.customer_name}</button>
                        {/* One time fact at every width: "Pickup 2:00 PM", "Return 5:00 PM", "Due back
                            Nov 28, 2026 · 4 days late", "Due back Dec 5, 2026". A bare pickup hour beside
                            "Late return" read as "due at noon today". */}
                        <InlineList
                          className="mt-1 text-xs text-muted-foreground"
                          items={[
                            <span className="tabular-nums">{when}</span>,
                            booking.pickup_location_id && (
                              <LocationBadge locationId={booking.pickup_location_id} showIcon={false} size="sm" />
                            ),
                          ]}
                        />
                      </div>
                      <div className="hidden sm:block text-sm font-semibold tabular-nums">{money(booking.total_value)}</div>
                      <ScheduleBadge booking={booking} className="hidden sm:flex" />
                    </li>
                    ))}
                  </ul>
                </div>
              ))}
              </div>
              <ShowMoreRow
                className="border-t border-border/60 mt-3 pb-0"
                nextStep={allTodayBookings.length - todayBookings.length}
                shown={todayBookings.length}
                total={allTodayBookings.length}
                noun="bookings today"
                onShowMore={() => setShowAllToday(true)}
              />
            </>
          )}
        </section>

        {/* Upcoming Bookings - Next 15 Days */}
        <UpcomingBookingsCard bookings={bookings} vehicles={vehicles}
          onBookingClick={(booking) => { setSelectedBooking(booking); setShowBookingDetails(true); }}
        />

        {/* Previous Bookings - Last 30 Days */}
        <PreviousBookingsCard bookings={bookings} vehicles={vehicles}
          onBookingClick={(booking) => { setSelectedBooking(booking); setShowBookingDetails(true); }}
        />
        </Card>
        </>)}
        </TabsContent>

        <TabsContent value="calendar">
          {loading ? <TabBodySkeleton figures={0} label="Loading bookings" /> : (
          <BookingCalendar 
            onNavigateToModule={(moduleId, context) => {
              if ((moduleId === 'book' || moduleId === 'core') && context?.customerId) {
                goToCustomerProfile(context.customerId);
              } else if (moduleId === 'motoriq' && context?.vehicleId) {
                goToVehicleDetails(context.vehicleId);
              } else if (moduleId === 'pulse' && context?.bookingId) {
                goToPayments(context.bookingId);
              }
            }}
          />
          )}
        </TabsContent>

        <TabsContent value="payments">
          {loading ? <TabBodySkeleton figures={3} label="Loading payments" /> : (
          <PaymentTracker
            focusBookingId={focusPaymentBookingId}
            onFocusHandled={() => setFocusPaymentBookingId(null)}
          />
          )}
        </TabsContent>
      </ModuleTabs>
      <ConfirmationDialog
        open={!!cancellingBookingId}
        onOpenChange={(open) => { if (!open) setCancellingBookingId(null); }}
        title="Decline booking?"
        description="Are you sure you want to decline this booking? This action cannot be undone."
        confirmText="Yes, decline"
        cancelText="Keep booking"
        variant="destructive"
        onConfirm={async () => {
          const id = cancellingBookingId;
          if (!id) return;
          setCancellingBookingId(null);
          const booking = bookings.find((b) => b.id === id);
          const isPaid = isPaidOrCaptured(booking);
          const bookingRef = booking?.booking_ref;
          if (isPaid && bookingRef) {
            try {
              const { data, error } = await supabase.functions.invoke('rent-refund-booking', {
                body: { booking_ref: bookingRef },
              });
              const bodyError = (data as { error?: unknown } | null)?.error;
              if (error || bodyError) {
                const msg = error
                  ? await describeFunctionError(error, 'The refund did not go through.')
                  : describeError(bodyError, 'The refund did not go through.');
                toast.error(`Refund failed: ${msg}`);
                return;
              }
              toast.success('Booking declined and refunded');
            } catch (e) {
              toast.error(`Refund failed: ${describeError(e, 'The refund did not go through.')}`);
            }
          } else {
            updateBookingStatus(id, 'cancelled');
          }
        }}
      />
    </>
  );
};

export default BookEnhanced;
