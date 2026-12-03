import { useState, useEffect, useRef } from "react";
import { useModuleNavigation } from "@/hooks/useModuleNavigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { KpiMoney, KpiRail } from "@/components/common/KpiRail";
import { EmptyState } from "@/components/common/EmptyState";
import { InlineList } from "@/components/common/InlineList";
import { VehicleImageDialog } from "@/components/dialogs/VehicleImageDialog";
import { 
  DollarSign, 
  Clock, 
  CheckCircle,
  AlertCircle,
  Loader2,
  Shield,
  ShieldCheck,
  ShieldX,
  Mail,
  SearchX,
} from "lucide-react";
import { RecordPaymentDialog } from "@/components/dialogs/RecordPaymentDialog";
import { Database } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/utils";
import { describeFunctionError } from "@/lib/functionError";
import { describeError } from "@/lib/describeError";
import {
  getPaymentDueStatus,
  groupLapsedPayments,
  isPaymentOverdue,
  isPaymentWindowLapsed,
  PAYMENT_FILTER_ACTION,
  PAYMENT_FILTER_HEADING,
  type PaymentDueFilter,
} from "@/lib/paymentDueStatus";
import { showMoreCountFor, showMoreSlice, SHOW_MORE_STEP } from "@/lib/showMore";
import { ShowMoreRow } from "@/components/dashboard/ShowMoreRow";
import { format } from "date-fns";
import { outstandingBalances } from "@/lib/outstandingBalances";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

type Booking = Database['public']['Tables']['bookings']['Row'];

/** Outstanding rows shown at first, and added by each "Show more" (the same step as Fleet and Customers). */
const PAGE_SIZE = SHOW_MORE_STEP;
type DueFilter = PaymentDueFilter;
/** Dates read the same everywhere: "Mar 4, 2026", and "Mar 4, 2026 · 2:30 PM" with a time. */
const formatDay = (value: string | Date) => format(new Date(value), "MMM d, yyyy");
const formatDayTime = (value: string | Date) => format(new Date(value), "MMM d, yyyy · h:mm a");
/** Row buttons are 40 px until lg: a 768 px tablet is a touch device. */
const ROW_BUTTON = "h-10 lg:h-9";
/**
 * From xl the payments list is a table: one column template for the header and every row (rows are
 * subgrids, so a column is as wide as its widest cell in any row).
 */
const PAYMENT_TABLE = "xl:grid xl:grid-cols-[minmax(12rem,1fr)_repeat(3,minmax(6rem,auto))_minmax(7rem,auto)_auto_auto]";
const PAYMENT_ROW_GRID = "xl:col-span-full xl:grid xl:grid-cols-subgrid xl:items-center xl:gap-x-6";

interface PaymentTrackerProps {
  /** Booking to scroll to + highlight when arriving from a booking card. */
  focusBookingId?: string | null;
  onFocusHandled?: () => void;
}

export const PaymentTracker = ({ focusBookingId, onFocusHandled }: PaymentTrackerProps = {}) => {
  const { bookings, payments, vehicles, createPayment } = useLocationFilteredFleet();
  const { goToCustomerProfile, goToBookingDetails } = useModuleNavigation();
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [showRecordPayment, setShowRecordPayment] = useState(false);
  const [showVehicleImage, setShowVehicleImage] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<{
    name: string; make: string; model: string; year: number; status: string; dailyRate: number;
  } | null>(null);

  // Hold action state
  const [holdActionLoading, setHoldActionLoading] = useState<string | null>(null);
  const [captureDialog, setCaptureDialog] = useState<{ paymentIntentId: string; maxAmount: number } | null>(null);
  const [captureAmount, setCaptureAmount] = useState(0);
  const [pendingSearch, setPendingSearch] = useState("");
  const [dueFilter, setDueFilter] = useState<DueFilter>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [highlightedBookingId, setHighlightedBookingId] = useState<string | null>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  // Re-sending the renter's existing secure payment link. No new charge is
  // created — the same session and the same deadline are re-mailed.
  const [sendingLinkId, setSendingLinkId] = useState<string | null>(null);

  const handleSendPaymentLink = async (booking: { id: string; status: string; customer_email?: string | null }) => {
    setSendingLinkId(booking.id);
    try {
      const expired = booking.status === "payment_expired";
      const { data, error } = await supabase.functions.invoke(
        expired ? "rent-approve-booking" : "rent-resend-payment-link",
        { body: { booking_id: booking.id } },
      );
      if (error) throw new Error(await describeFunctionError(error));
      const sent = data as { payment_due_at?: string | null; sent_to?: string | null } | null;
      const deadline = sent?.payment_due_at ? ` · due ${formatDayTime(sent.payment_due_at)}` : "";
      toast.success(
        `Payment link emailed to ${sent?.sent_to || booking.customer_email || "the renter"}${deadline}`,
      );
    } catch (e) {
      toast.error(describeError(e, "Could not send payment link"));
    } finally {
      setSendingLinkId(null);
    }
  };

  const handleVehicleClick = (vehicleId: string) => {
    const vehicle = vehicles.find(v => v.id === vehicleId);
    if (vehicle) {
      setSelectedVehicle({
        name: vehicle.name, make: vehicle.make, model: vehicle.model,
        year: vehicle.year, status: vehicle.status, dailyRate: Number(vehicle.current_rate),
      });
      setShowVehicleImage(true);
    }
  };

  // What is owed: one rule shared with Home's "N balances outstanding" row (src/lib/outstandingBalances),
  // so the two screens give the same count and sum. Overdue first (longest overdue on top), then by
  // what falls due soonest, so the list can be worked from the top.
  const now = new Date();
  const withVehicle = <T extends { vehicle_id: string | null }>(b: T) => ({
    ...b,
    vehicle: vehicles.find(v => v.id === b.vehicle_id),
  });
  const outstanding = outstandingBalances(bookings, payments, now);
  const pendingPayments = outstanding.owed.map(withVehicle);
  // Lapsed payment windows are not owed (the renter can no longer pay); they are listed after the
  // others, under one heading, so the operator can re-approve one.
  const lapsedPayments = outstanding.lapsed.map(withVehicle);
  type PaymentRow = (typeof pendingPayments)[number];
  const overduePayments = pendingPayments.filter(b => isPaymentOverdue(b, now));
  const notDueCount = pendingPayments.length - overduePayments.length;

  const dueFiltered = dueFilter === 'overdue'
    ? overduePayments
    : dueFilter === 'not_due'
      ? pendingPayments.filter(b => !isPaymentOverdue(b, now))
      : [...pendingPayments, ...lapsedPayments];

  // Busy tenants can have long outstanding lists — let them find one fast.
  const matchingPendingPayments = pendingSearch.trim()
    ? dueFiltered.filter((b) => {
        const q = pendingSearch.trim().toLowerCase();
        return [
          b.customer_name,
          b.customer_email,
          b.booking_ref,
          b.vehicle_name,
          b.vehicle?.name,
        ]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      })
    : dueFiltered;

  // Lapsed payment windows are gathered at the end under one heading that says it once.
  const { ordered: orderedPendingPayments, firstLapsedIndex, lapsedCount } = groupLapsedPayments(matchingPendingPayments);

  // Only a step of rows is mounted at a time; "Show more" adds the next step.
  const { shown: visiblePendingPayments, nextStep } = showMoreSlice(orderedPendingPayments, visibleCount, { step: PAGE_SIZE });

  // The three summary figures are the filter: pressing one lists those bookings, and the rail marks
  // the one that is on (pressed).
  const chooseFilter = (next: DueFilter) => { setDueFilter(next); setVisibleCount(PAGE_SIZE); };

  // Deep-link from a booking card: scroll to the row and flag it briefly.
  useEffect(() => {
    if (!focusBookingId || bookings.length === 0) return;
    const targetIndex = [...pendingPayments, ...lapsedPayments].findIndex((b) => b.id === focusBookingId);
    if (targetIndex >= 0) {
      setHighlightedBookingId(focusBookingId);
      setPendingSearch("");
      setDueFilter('all');
      // Make sure the row is on a mounted page before scrolling to it.
      const pagesNeeded = showMoreCountFor(targetIndex, PAGE_SIZE);
      setVisibleCount((c) => Math.max(c, pagesNeeded));
      // Two frames: the first lets the extra page mount.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        rowRefs.current[focusBookingId]?.scrollIntoView({ behavior: "smooth", block: "center" });
      }));
      const t = setTimeout(() => setHighlightedBookingId(null), 4000);
      onFocusHandled?.();
      return () => clearTimeout(t);
    }
    const settled = bookings.find((b) => b.id === focusBookingId);
    toast.info(
      settled
        ? `${settled.booking_ref || "This booking"} has no outstanding balance.`
        : "That booking isn't in the outstanding list.",
    );
    onFocusHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusBookingId, bookings.length]);


  const totalPending = outstanding.total;
  const totalOverdue = overduePayments.reduce((sum, b) => sum + b.amountDue, 0);
  
  const bookingCount = (n: number) => `${n} ${n === 1 ? 'booking' : 'bookings'}`;

  const handleRecordPayment = (booking: Booking) => {
    setSelectedBooking(booking);
    setShowRecordPayment(true);
  };

  const handleCaptureHold = async (paymentIntentId: string, amount?: number) => {
    setHoldActionLoading(paymentIntentId);
    try {
      const { data, error } = await supabase.functions.invoke('stripe-capture-hold', {
        body: { payment_intent_id: paymentIntentId, capture_amount: amount },
      });
      if (error) throw new Error(await describeFunctionError(error, "The hold could not be captured."));
      toast.success(`Hold captured: ${formatCurrency(data.amount_captured, 2)}`);
      setCaptureDialog(null);
    } catch (err) {
      toast.error(describeError(err, "The hold could not be captured."));
    } finally {
      setHoldActionLoading(null);
    }
  };

  const handleReleaseHold = async (paymentIntentId: string) => {
    setHoldActionLoading(paymentIntentId);
    try {
      const { error } = await supabase.functions.invoke('stripe-release-hold', {
        body: { payment_intent_id: paymentIntentId },
      });
      if (error) throw new Error(await describeFunctionError(error, "The hold could not be released."));
      toast.success("Security deposit hold released");
    } catch (err) {
      toast.error(describeError(err, "The hold could not be released."));
    } finally {
      setHoldActionLoading(null);
    }
  };

  const getPaymentStatusBadge = (booking: PaymentRow) => {
    switch (getPaymentDueStatus(booking, now)) {
      case 'hold_active':
        return <Badge className="bg-primary/10 text-primary-text border-primary/30 whitespace-nowrap"><Shield className="w-3 h-3 mr-1" />Hold active</Badge>;
      case 'paid':
        return <Badge className="bg-success/10 text-success-text border-success/30 whitespace-nowrap"><CheckCircle className="w-3 h-3 mr-1" />Paid</Badge>;
      case 'overdue':
        return <Badge className="bg-destructive/10 text-destructive-text border-destructive/30 whitespace-nowrap"><AlertCircle className="w-3 h-3 mr-1" />Overdue</Badge>;
      case 'deposit_paid':
        return <Badge className="bg-warning/10 text-warning-text border-warning/30 whitespace-nowrap"><Clock className="w-3 h-3 mr-1" />Deposit paid</Badge>;
      default:
        return <Badge className="bg-muted text-muted-foreground border-border whitespace-nowrap"><Clock className="w-3 h-3 mr-1" />Not yet due</Badge>;
    }
  };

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

      {/* Capture Dialog */}
      <Dialog open={!!captureDialog} onOpenChange={() => setCaptureDialog(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-success-text" />
              Capture hold
            </DialogTitle>
            <DialogDescription>
              Charge the customer's card for all or part of the held amount.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            <div className="space-y-1">
              <Label>Capture amount (max {formatCurrency(captureDialog?.maxAmount ?? 0, 2)})</Label>
              <div className="relative">
                <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="number"
                  min="0.01"
                  max={captureDialog?.maxAmount}
                  step="0.01"
                  value={captureAmount || ""}
                  onChange={(e) => setCaptureAmount(parseFloat(e.target.value) || 0)}
                  className="pl-10"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCaptureDialog(null)}>Cancel</Button>
            <Button
              onClick={() => captureDialog && handleCaptureHold(captureDialog.paymentIntentId, captureAmount || undefined)}
              disabled={!!holdActionLoading}
            >
              {holdActionLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              Capture {formatCurrency(captureAmount > 0 ? captureAmount : captureDialog?.maxAmount ?? 0, 2)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="space-y-6">
        {/* Summary: what is owed, how much of it is late, and how much is not late yet. Each figure is
            also the filter for the list below, so the three counts are stated once, not three times. */}
        <KpiRail
          label="Payment totals"
          items={[
            {
              key: "outstanding",
              label: "Outstanding",
              value: <KpiMoney amount={totalPending} />,
              hint: bookingCount(pendingPayments.length),
              pressed: dueFilter === 'all',
              onClick: () => chooseFilter('all'),
              actionLabel: PAYMENT_FILTER_ACTION.all,
            },
            {
              key: "overdue",
              label: "Overdue",
              value: <KpiMoney amount={totalOverdue} />,
              hint: bookingCount(overduePayments.length),
              pressed: dueFilter === 'overdue',
              tone: overduePayments.length > 0 ? "danger" : "default",
              onClick: () => chooseFilter('overdue'),
              actionLabel: PAYMENT_FILTER_ACTION.overdue,
            },
            {
              key: "not-due",
              label: "Not yet due",
              value: <KpiMoney amount={Math.max(0, totalPending - totalOverdue)} />,
              hint: bookingCount(notDueCount),
              pressed: dueFilter === 'not_due',
              onClick: () => chooseFilter('not_due'),
              actionLabel: PAYMENT_FILTER_ACTION.not_due,
            },
          ]}
        />

        {/* Payment list: one surface, flat rows separated by hairlines */}
        <Card variant="flat" className="overflow-hidden">
          <div className="p-4 sm:p-6 sm:pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {/* The heading names the active filter; the counts live in the summary row above. */}
              <h2 className="text-base font-semibold" aria-live="polite">{PAYMENT_FILTER_HEADING[dueFilter]}</h2>
              {dueFilter !== 'all' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={`${ROW_BUTTON} px-2 text-primary-text hover:text-primary-text`}
                  onClick={() => chooseFilter('all')}
                >
                  Show all
                </Button>
              )}
            </div>
            <Input
              placeholder="Search customer, booking ref, vehicle..."
              aria-label="Search outstanding payments"
              value={pendingSearch}
              onChange={(e) => { setPendingSearch(e.target.value); setVisibleCount(PAGE_SIZE); }}
              className="sm:w-72"
            />
          </div>
          </div>

          {visiblePendingPayments.length === 0 ? (
            <EmptyState
              variant="inline"
              className="border-t border-border/60"
              icon={pendingSearch && pendingPayments.length > 0 ? SearchX : CheckCircle}
              title={
                pendingPayments.length === 0
                  ? "All payments are up to date"
                  : pendingSearch
                    ? "No matching payments"
                    : dueFilter === 'overdue'
                      ? "Nothing is overdue"
                      : "Nothing else is outstanding"
              }
              description={
                pendingPayments.length > 0 && pendingSearch
                  ? "Try another customer, booking reference or vehicle."
                  : "Nothing to collect in this list right now."
              }
              action={
                pendingPayments.length > 0 && (pendingSearch || dueFilter !== 'all')
                  ? {
                      label: "Show all outstanding",
                      variant: "outline",
                      onClick: () => { setPendingSearch(""); chooseFilter('all'); },
                    }
                  : undefined
              }
            />
          ) : (
            // Phone and tablet: one block per booking with its figures labelled. From xl the list is a
            // table: the column names once, in the header row, and one line per booking (the labels
            // stay for screen readers).
            <div className={PAYMENT_TABLE}>
              <div className={`hidden xl:grid ${PAYMENT_ROW_GRID} px-6 py-2 border-t border-border/60 text-xs text-muted-foreground`} aria-hidden="true">
                <span className="xl:col-start-1">Booking</span>
                <span className="xl:col-start-2 text-right">Total</span>
                <span className="xl:col-start-3 text-right">Paid</span>
                <span className="xl:col-start-4 text-right">Balance</span>
                <span className="xl:col-start-5">Due or pickup</span>
                <span className="xl:col-start-6">Status</span>
                <span className="xl:col-start-7 sr-only">Actions</span>
              </div>
              {visiblePendingPayments.map((booking, index) => {
                const carName = booking.vehicle?.name || booking.vehicle_name;
                const payBy = booking.isMarketplace && booking.payment_due_at && booking.status === 'pending_payment';
                return (
                <div key={booking.id} className="xl:contents">
                {index === firstLapsedIndex && (
                  // Said once for the whole group, not under every booking in it.
                  <div className="xl:col-span-full px-4 sm:px-6 pt-5 pb-3 border-t border-border/60 bg-muted/30">
                    <h3 className="text-sm font-semibold">
                      Payment window lapsed{' '}
                      <span className="font-normal text-muted-foreground tabular-nums">{lapsedCount}</span>
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Not counted as outstanding: the renter can no longer pay these. Re-approve one to set a new deadline and email a new link.
                    </p>
                  </div>
                )}
                <div
                  ref={(el) => { rowRefs.current[booking.id] = el; }}
                  className={`${PAYMENT_ROW_GRID} px-4 sm:px-6 py-4 xl:py-3 border-t border-border/60 transition-colors ${
                    highlightedBookingId === booking.id
                      ? "ring-2 ring-inset ring-primary/40 bg-primary/5"
                      : ""
                  }`}
                >
                  <div className="flex items-start justify-between mb-3 gap-3 xl:contents">
                    <div className="min-w-0 xl:col-start-1 xl:row-start-1">
                      {/* The car and reference open the booking; the parts wrap whole, never behind a "·". */}
                      <button
                        type="button"
                        className="link-hit block max-w-full text-left rounded-sm hover:text-primary-text transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        aria-label={`Open booking ${[carName, booking.booking_ref].filter(Boolean).join(' ')}`}
                        onClick={() => goToBookingDetails(booking.id)}
                      >
                        <InlineList
                          className="row-title text-sm"
                          items={[carName, booking.booking_ref && (
                            <span className="text-muted-foreground font-normal whitespace-nowrap">{booking.booking_ref}</span>
                          )]}
                        />
                      </button>
                      {booking.customer_id ? (
                        <button
                          type="button"
                          className="link-hit block max-w-full truncate text-left text-sm text-muted-foreground hover:text-primary-text transition-colors mt-1 xl:mt-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          aria-label={`Open ${booking.customer_name}'s profile`}
                          onClick={() => booking.customer_id && goToCustomerProfile(booking.customer_id)}
                        >{booking.customer_name}</button>
                      ) : (
                        <p className="mt-1 xl:mt-0 text-sm text-muted-foreground truncate">{booking.customer_name}</p>
                      )}
                    </div>
                    <div className="flex-shrink-0 xl:col-start-6 xl:row-start-1">{getPaymentStatusBadge(booking)}</div>
                  </div>

                  <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 mb-3 text-sm xl:contents">
                    <div className="xl:col-start-2 xl:row-start-1 xl:text-right">
                      <dt className="text-xs text-muted-foreground xl:sr-only">Total</dt>
                      <dd className="font-medium tabular-nums">{formatCurrency(booking.totalDue)}</dd>
                    </div>
                    <div className="xl:col-start-3 xl:row-start-1 xl:text-right">
                      <dt className="text-xs text-muted-foreground xl:sr-only">Paid</dt>
                      {/* Green only when money has actually come in; nothing paid is not good news. */}
                      <dd className={`font-medium tabular-nums ${booking.totalPaid > 0 ? 'text-success-text' : 'text-muted-foreground'}`}>{formatCurrency(booking.totalPaid)}</dd>
                    </div>
                    <div className="xl:col-start-4 xl:row-start-1 xl:text-right">
                      <dt className="text-xs text-muted-foreground xl:sr-only">Balance</dt>
                      <dd className={`font-medium tabular-nums ${isPaymentOverdue(booking, now) ? 'text-destructive-text' : ''}`}>
                        {formatCurrency(booking.amountDue)}
                      </dd>
                    </div>
                    <div className="xl:col-start-5 xl:row-start-1">
                      <dt className="text-xs text-muted-foreground xl:sr-only">{payBy ? 'Payment due by' : 'Pickup'}</dt>
                      <dd className="font-medium tabular-nums">
                        {payBy && booking.payment_due_at ? formatDayTime(booking.payment_due_at) : formatDay(booking.start_date)}
                      </dd>
                    </div>
                  </dl>

                  {/* Hold info */}
                  {booking.activeHold && (
                    <p className="mb-3 xl:mb-0 xl:mt-1 xl:col-start-1 xl:col-span-5 xl:row-start-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <Shield className="w-4 h-4 text-primary flex-shrink-0" aria-hidden />
                      <span className="font-medium text-primary-text">Authorization hold active</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {formatCurrency(Number(booking.activeHold.amount))} held on customer's card
                        {booking.activeHold.hold_expires_at && (
                          <> · Expires {formatDay(booking.activeHold.hold_expires_at)}</>
                        )}
                      </span>
                    </p>
                  )}

                  {/* The row's own action, on the right; the car name above opens the booking. */}
                  <div className="flex gap-2 flex-wrap justify-end xl:col-start-7 xl:row-start-1">
                    {/* Hold actions */}
                    {booking.activeHold && booking.activeHold.stripe_payment_intent_id && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setCaptureAmount(Number(booking.activeHold!.amount));
                            setCaptureDialog({
                              paymentIntentId: booking.activeHold!.stripe_payment_intent_id!,
                              maxAmount: Number(booking.activeHold!.amount),
                            });
                          }}
                          disabled={holdActionLoading === booking.activeHold.stripe_payment_intent_id}
                          className={`flex-1 sm:flex-none ${ROW_BUTTON}`}
                        >
                          {holdActionLoading === booking.activeHold.stripe_payment_intent_id ? (
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          ) : (
                            <ShieldCheck className="w-4 h-4 mr-2" />
                          )}
                          Capture hold
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleReleaseHold(booking.activeHold!.stripe_payment_intent_id!)}
                          disabled={holdActionLoading === booking.activeHold.stripe_payment_intent_id}
                          className={`flex-1 sm:flex-none ${ROW_BUTTON}`}
                        >
                          <ShieldX className="w-4 h-4 mr-2" />
                          Release hold
                        </Button>
                      </>
                    )}

                    {/* Marketplace: the renter pays through their secure link,
                        so the operator's lever is re-sending that link (or
                        re-approving once the window lapsed). No charge here. */}
                    {booking.isMarketplace && (booking.status === 'pending_payment' || booking.status === 'payment_expired') && (
                      <Button
                        size="sm"
                        variant="outline"
                        className={`flex-1 sm:flex-none ${ROW_BUTTON}`}
                        disabled={sendingLinkId === booking.id}
                        onClick={() => handleSendPaymentLink(booking)}
                      >
                        {sendingLinkId === booking.id ? (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        ) : (
                          <Mail className="w-4 h-4 mr-2" />
                        )}
                        {booking.status === 'payment_expired' ? 'Re-approve & send link' : 'Send payment link'}
                      </Button>
                    )}

                    {/* Standard payment actions — hidden on marketplace bookings.
                        Marketplace deposits use the setup-session → off-session hold
                        flow (DepositPanel), never manual Record Payment which would
                        bypass the exotiq fee leg and platform routing. */}
                    {!booking.isMarketplace && !booking.activeHold && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRecordPayment(booking)}
                        className={`flex-1 sm:flex-none ${ROW_BUTTON}`}
                      >
                        <DollarSign className="w-4 h-4 mr-2" />
                        {booking.depositPaid ? 'Collect balance' : 'Record payment'}
                      </Button>
                    )}
                  </div>
                  {/* A lapsed window is explained once, in the group heading above. */}
                  {booking.isMarketplace && !isPaymentWindowLapsed(booking) && (
                    <p className="mt-2 xl:mt-1 xl:col-start-1 xl:col-span-5 text-xs text-muted-foreground">
                      {booking.status === 'pending_payment'
                        ? `Renter has the payment link${booking.payment_due_at ? ` · due ${formatDayTime(booking.payment_due_at)}` : ''}`
                        : 'Awaiting your approval — approving emails the renter their payment link.'}
                    </p>
                  )}
                </div>
                </div>
                );
              })}
              <ShowMoreRow
                className="xl:col-span-full border-t border-border/60"
                nextStep={nextStep}
                shown={visiblePendingPayments.length}
                total={orderedPendingPayments.length}
                noun="payments"
                onShowMore={() => setVisibleCount((c) => c + PAGE_SIZE)}
              />
            </div>
          )}
        </Card>

        {selectedBooking && (
          <RecordPaymentDialog
            open={showRecordPayment}
            onOpenChange={setShowRecordPayment}
            booking={selectedBooking}
            onSubmit={createPayment}
          />
        )}
      </div>
    </>
  );
};
