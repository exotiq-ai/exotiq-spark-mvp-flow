import { useState, useEffect, useRef } from "react";
import { useModuleNavigation } from "@/hooks/useModuleNavigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { KpiMoney, KpiRail } from "@/components/common/KpiRail";
import { EmptyState } from "@/components/common/EmptyState";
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
  Undo2,
  Mail,
  ExternalLink,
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
  sortOutstandingPayments,
  PAYMENT_FILTER_ACTION,
  PAYMENT_FILTER_HEADING,
  type PaymentDueFilter,
} from "@/lib/paymentDueStatus";
import { showMoreCountFor, showMoreSlice, SHOW_MORE_STEP } from "@/lib/showMore";
import { ShowMoreRow } from "@/components/dashboard/ShowMoreRow";
import { format } from "date-fns";
import { isPaidOrCaptured } from "@/lib/bookingPaymentState";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Booking = Database['public']['Tables']['bookings']['Row'];

/** Outstanding rows shown at first, and added by each "Show more" (the same step as Fleet and Customers). */
const PAGE_SIZE = SHOW_MORE_STEP;
type DueFilter = PaymentDueFilter;
/** Dates read the same everywhere: "Mar 4, 2026", and "Mar 4, 2026 · 2:30 PM" with a time. */
const formatDay = (value: string | Date) => format(new Date(value), "MMM d, yyyy");
const formatDayTime = (value: string | Date) => format(new Date(value), "MMM d, yyyy · h:mm a");
/** Row buttons are 40 px until lg: a 768 px tablet is a touch device. */
const ROW_BUTTON = "h-10 lg:h-9";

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
  const [refundDialog, setRefundDialog] = useState<{ paymentIntentId: string; maxAmount: number } | null>(null);
  const [refundAmount, setRefundAmount] = useState(0);
  const [refundReason, setRefundReason] = useState("requested_by_customer");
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

  const bookingsWithPaymentStatus = bookings.map(booking => {
    const bookingPayments = payments.filter(p => p.booking_id === booking.id);
    const totalPaid = bookingPayments
      .filter(p => p.payment_status === 'completed')
      .reduce((sum, p) => sum + Number(p.amount), 0);
    const vehicle = vehicles.find(v => v.id === booking.vehicle_id);
    const activeHold = bookingPayments.find(p =>
      p.hold_status === 'authorized' && p.stripe_payment_intent_id
    );

    // Marketplace bookings owe: rental total + Exotiq fee + protection.
    // Security deposit (M6-D3) is a hold placed at pickup, never billed as due.
    const isMarketplace = booking.booking_source === 'marketplace';
    const marketplaceTotalDue = isMarketplace
      ? Number(booking.total_value || 0)
        + (Number(booking.platform_fee_cents || 0) + Number(booking.protection_total_cents || 0)) / 100
      : Number(booking.total_value || 0);
    
    // Cluster A: for marketplace bookings, PI presence is authoritative
    // over the ledger. A late webhook mirror shouldn't make a paid booking
    // look unpaid — and manual "record payment" is forbidden on marketplace
    // anyway.
    const marketplaceCaptured = isMarketplace && isPaidOrCaptured(booking);
    const depositPaid = bookingPayments.some(p => p.payment_type === 'deposit' && p.payment_status === 'completed');
    const balancePaid = marketplaceCaptured || totalPaid >= marketplaceTotalDue - 0.01;

    return {
      ...booking,
      vehicle,
      totalPaid,
      totalDue: marketplaceTotalDue,
      amountDue: marketplaceCaptured ? 0 : Math.max(0, marketplaceTotalDue - totalPaid),
      depositPaid,
      balancePaid,
      activeHold,
      hasActiveHold: !!activeHold,
      isMarketplace,
    };
  });

  // Overdue first (longest overdue on top), then by what falls due soonest, so the list can be
  // worked from the top. "Overdue" is one rule (src/lib/paymentDueStatus) shared by the totals,
  // the filter and the badge on each row.
  const now = new Date();
  const pendingPayments = sortOutstandingPayments(
    bookingsWithPaymentStatus.filter(
      b => (b.status === 'pending' || b.status === 'pending_payment' || b.status === 'confirmed' || b.status === 'payment_expired') && !b.balancePaid
    ),
    now,
  );
  const overduePayments = pendingPayments.filter(b => isPaymentOverdue(b, now));
  const notDueCount = pendingPayments.length - overduePayments.length;

  const dueFiltered = dueFilter === 'overdue'
    ? overduePayments
    : dueFilter === 'not_due'
      ? pendingPayments.filter(b => !isPaymentOverdue(b, now))
      : pendingPayments;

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
    const targetIndex = groupLapsedPayments(pendingPayments).ordered.findIndex((b) => b.id === focusBookingId);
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


  const totalPending = pendingPayments.reduce((sum, b) => sum + b.amountDue, 0);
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
      toast.success(`Hold captured: $${data.amount_captured.toFixed(2)}`);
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

  const handleRefund = async (paymentIntentId: string, amount?: number, reason?: string) => {
    setHoldActionLoading(paymentIntentId);
    try {
      const { data, error } = await supabase.functions.invoke('stripe-create-refund', {
        body: { payment_intent_id: paymentIntentId, amount, reason },
      });
      if (error) throw new Error(await describeFunctionError(error, "The refund did not go through."));
      toast.success(`Refund processed: $${data.amount_refunded.toFixed(2)}`);
      setRefundDialog(null);
    } catch (err) {
      toast.error(describeError(err, "The refund did not go through."));
    } finally {
      setHoldActionLoading(null);
    }
  };

  const getPaymentStatusBadge = (booking: typeof bookingsWithPaymentStatus[0]) => {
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
              <Label>Capture amount (max ${captureDialog?.maxAmount.toFixed(2)})</Label>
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
              Capture ${captureAmount > 0 ? captureAmount.toFixed(2) : captureDialog?.maxAmount.toFixed(2)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Refund Dialog */}
      <Dialog open={!!refundDialog} onOpenChange={() => setRefundDialog(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Undo2 className="h-5 w-5 text-warning-text" />
              Issue refund
            </DialogTitle>
            <DialogDescription>
              Refund all or part of a completed payment back to the customer.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            <div className="space-y-1">
              <Label>Refund amount (max ${refundDialog?.maxAmount.toFixed(2)})</Label>
              <div className="relative">
                <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="number"
                  min="0.01"
                  max={refundDialog?.maxAmount}
                  step="0.01"
                  value={refundAmount || ""}
                  onChange={(e) => setRefundAmount(parseFloat(e.target.value) || 0)}
                  className="pl-10"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Reason</Label>
              <Select value={refundReason} onValueChange={setRefundReason}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="requested_by_customer">Customer request</SelectItem>
                  <SelectItem value="duplicate">Duplicate charge</SelectItem>
                  <SelectItem value="damage_deduction">Damage deduction adjustment</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRefundDialog(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => refundDialog && handleRefund(refundDialog.paymentIntentId, refundAmount || undefined, refundReason)}
              disabled={!!holdActionLoading}
            >
              {holdActionLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              Refund ${refundAmount > 0 ? refundAmount.toFixed(2) : refundDialog?.maxAmount.toFixed(2)}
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
              <h2 className="text-lg font-semibold" aria-live="polite">{PAYMENT_FILTER_HEADING[dueFilter]}</h2>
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
            <div>
              {visiblePendingPayments.map((booking, index) => (
                <div key={booking.id}>
                {index === firstLapsedIndex && (
                  // Said once for the whole group, not under every booking in it.
                  <div className="px-4 sm:px-6 pt-5 pb-3 border-t border-border/60 bg-muted/30">
                    <h3 className="text-sm font-semibold">
                      Payment window lapsed{' '}
                      <span className="font-normal text-muted-foreground tabular-nums">{lapsedCount}</span>
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      The renter can no longer pay these. Re-approve one to set a new deadline and email a new link.
                    </p>
                  </div>
                )}
                <div
                  ref={(el) => { rowRefs.current[booking.id] = el; }}
                  className={`px-4 sm:px-6 py-4 border-t border-border/60 transition-colors ${
                    highlightedBookingId === booking.id
                      ? "ring-2 ring-inset ring-primary/40 bg-primary/5"
                      : ""
                  }`}
                >
                  <div className="flex items-start justify-between mb-3 gap-3">
                    <div className="min-w-0">
                      {/* Plain text: "View booking" below is the one way into the booking. The reference
                          never breaks mid-token; it drops to the next line whole. */}
                      <p className="font-semibold">
                        {booking.vehicle?.name || booking.vehicle_name || booking.booking_ref}
                        {booking.booking_ref && (booking.vehicle?.name || booking.vehicle_name) && (
                          <>
                            {/* Phone: the reference is its own line by design, with no dot to open it. */}
                            <span className="hidden sm:inline" aria-hidden="true"> · </span>
                            <span className="block sm:inline text-muted-foreground font-normal text-sm sm:text-base whitespace-nowrap">{booking.booking_ref}</span>
                          </>
                        )}
                      </p>
                      {booking.customer_id ? (
                        // A text link with a 40 px hit area on touch widths (the padding is given back as
                        // negative margin so the row keeps its height).
                        <button
                          type="button"
                          className="block max-w-full text-left text-sm text-muted-foreground hover:text-primary transition-colors py-2.5 -my-1.5 lg:py-0 lg:my-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          aria-label={`Open ${booking.customer_name}'s profile`}
                          onClick={() => booking.customer_id && goToCustomerProfile(booking.customer_id)}
                        >{booking.customer_name}</button>
                      ) : (
                        <p className="text-sm text-muted-foreground">{booking.customer_name}</p>
                      )}
                    </div>
                    {getPaymentStatusBadge(booking)}
                  </div>


                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 mb-3 text-sm">
                    <div>
                      <div className="text-xs text-muted-foreground">Total amount</div>
                      <div className="font-medium tabular-nums">{formatCurrency(booking.totalDue)}</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Paid</div>
                      {/* Green only when money has actually come in; $0 paid is not good news. */}
                      <div className={`font-medium tabular-nums ${booking.totalPaid > 0 ? 'text-success-text' : 'text-muted-foreground'}`}>{formatCurrency(booking.totalPaid)}</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Balance due</div>
                      <div className={`font-medium tabular-nums ${isPaymentOverdue(booking, now) ? 'text-destructive-text' : ''}`}>
                        {formatCurrency(booking.amountDue)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">
                        {booking.isMarketplace && booking.payment_due_at && booking.status === 'pending_payment'
                          ? 'Payment due by'
                          : 'Pickup date'}
                      </div>
                      <div className="font-medium tabular-nums">
                        {booking.isMarketplace && booking.payment_due_at && booking.status === 'pending_payment'
                          ? formatDayTime(booking.payment_due_at)
                          : formatDay(booking.start_date)}
                      </div>
                    </div>
                  </div>

                  {/* Hold info */}
                  {booking.activeHold && (
                    <p className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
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

                  {/* Same order on every row: "View booking" on the left, the row's own action on the right. */}
                  <div className="flex gap-2 flex-wrap items-center">
                    <Button
                      size="sm"
                      variant="ghost"
                      className={ROW_BUTTON}
                      onClick={() => goToBookingDetails(booking.id)}
                    >
                      <ExternalLink className="w-4 h-4 mr-2" />
                      View booking
                    </Button>
                    <div className="flex gap-2 flex-wrap flex-1 justify-end">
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
                    {!booking.isMarketplace && !booking.activeHold && !booking.depositPaid && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRecordPayment(booking)}
                        className={`flex-1 sm:flex-none ${ROW_BUTTON}`}
                      >
                        <DollarSign className="w-4 h-4 mr-2" />
                        Record payment
                      </Button>
                    )}
                    {!booking.isMarketplace && !booking.activeHold && booking.depositPaid && !booking.balancePaid && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRecordPayment(booking)}
                        className={`flex-1 sm:flex-none ${ROW_BUTTON}`}
                      >
                        <DollarSign className="w-4 h-4 mr-2" />
                        Collect balance
                      </Button>
                    )}

                    {/* Refund action for completed Stripe payments */}
                    {booking.balancePaid && payments.find(p => 
                      p.booking_id === booking.id && 
                      p.payment_status === 'completed' && 
                      p.stripe_payment_intent_id
                    ) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const stripePayment = payments.find(p => 
                            p.booking_id === booking.id && 
                            p.payment_status === 'completed' && 
                            p.stripe_payment_intent_id
                          );
                          if (stripePayment) {
                            setRefundAmount(Number(stripePayment.amount));
                            setRefundDialog({
                              paymentIntentId: stripePayment.stripe_payment_intent_id!,
                              maxAmount: Number(stripePayment.amount),
                            });
                          }
                        }}
                        className={`flex-1 sm:flex-none ${ROW_BUTTON}`}
                      >
                        <Undo2 className="w-4 h-4 mr-2" />
                        Issue refund
                      </Button>
                    )}
                    </div>
                  </div>
                  {/* A lapsed window is explained once, in the group heading above. */}
                  {booking.isMarketplace && !booking.balancePaid && !isPaymentWindowLapsed(booking) && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {booking.status === 'pending_payment'
                        ? `Renter has the payment link${booking.payment_due_at ? ` · due ${formatDayTime(booking.payment_due_at)}` : ''}`
                        : 'Awaiting your approval — approving emails the renter their payment link.'}
                    </p>
                  )}
                </div>
                </div>

              ))}
              <ShowMoreRow
                className="border-t border-border/60"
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
