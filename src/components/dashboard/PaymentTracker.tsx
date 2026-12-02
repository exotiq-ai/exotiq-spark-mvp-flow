import { useState, useEffect, useRef } from "react";
import { useModuleNavigation } from "@/hooks/useModuleNavigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { KpiRail } from "@/components/common/KpiRail";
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
  ExternalLink
} from "lucide-react";
import { RecordPaymentDialog } from "@/components/dialogs/RecordPaymentDialog";
import { Database } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { formatCurrency, formatCurrencyCompact } from "@/lib/utils";
import { describeFunctionError } from "@/lib/functionError";
import { describeError } from "@/lib/describeError";
import { getPaymentDueStatus, isPaymentOverdue, sortOutstandingPayments } from "@/lib/paymentDueStatus";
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

/** Outstanding rows shown at first, and added by each "Show more". */
const PAGE_SIZE = 25;
type DueFilter = 'all' | 'overdue' | 'not_due';
/** A pressed filter is a primary tint, not a second filled button. */
const SELECTED_FILTER = 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary';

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
      const deadline = sent?.payment_due_at
        ? ` · due ${new Date(sent.payment_due_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`
        : "";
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

  // Only a page of rows is mounted at a time; "Show more" adds the next page.
  const visiblePendingPayments = matchingPendingPayments.slice(0, visibleCount);
  const remainingCount = matchingPendingPayments.length - visiblePendingPayments.length;

  // Deep-link from a booking card: scroll to the row and flag it briefly.
  useEffect(() => {
    if (!focusBookingId || bookings.length === 0) return;
    const targetIndex = pendingPayments.findIndex((b) => b.id === focusBookingId);
    if (targetIndex >= 0) {
      setHighlightedBookingId(focusBookingId);
      setPendingSearch("");
      setDueFilter('all');
      // Make sure the row is on a mounted page before scrolling to it.
      const pagesNeeded = Math.ceil((targetIndex + 1) / PAGE_SIZE) * PAGE_SIZE;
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
  // A summary figure is never cut: the full amount on phones (two columns) and on desktop, the
  // short form ($2.31M) on tablets, where three columns share the space beside the sidebar.
  const summaryMoney = (amount: number) => (
    <span title={formatCurrency(amount)}>
      <span className="sm:hidden lg:inline">{formatCurrency(amount)}</span>
      <span className="hidden sm:inline lg:hidden">{formatCurrencyCompact(amount)}</span>
    </span>
  );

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
        return <Badge className="bg-primary/10 text-primary border-primary/30"><Shield className="w-3 h-3 mr-1" />Hold Active</Badge>;
      case 'paid':
        return <Badge className="bg-success/10 text-success-text border-success/30"><CheckCircle className="w-3 h-3 mr-1" />Paid</Badge>;
      case 'overdue':
        return <Badge className="bg-destructive/10 text-destructive-text border-destructive/30"><AlertCircle className="w-3 h-3 mr-1" />Overdue</Badge>;
      case 'deposit_paid':
        return <Badge className="bg-warning/10 text-warning-text border-warning/30"><Clock className="w-3 h-3 mr-1" />Deposit Paid</Badge>;
      default:
        return <Badge className="bg-muted text-muted-foreground border-border"><Clock className="w-3 h-3 mr-1" />Not yet due</Badge>;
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
              Capture Hold
            </DialogTitle>
            <DialogDescription>
              Charge the customer's card for all or part of the held amount.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            <div className="space-y-1">
              <Label>Capture Amount (max ${captureDialog?.maxAmount.toFixed(2)})</Label>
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
              Issue Refund
            </DialogTitle>
            <DialogDescription>
              Refund all or part of a completed payment back to the customer.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            <div className="space-y-1">
              <Label>Refund Amount (max ${refundDialog?.maxAmount.toFixed(2)})</Label>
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
                  <SelectItem value="requested_by_customer">Customer Request</SelectItem>
                  <SelectItem value="duplicate">Duplicate Charge</SelectItem>
                  <SelectItem value="damage_deduction">Damage Deduction Adjustment</SelectItem>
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
        {/* Summary: what is owed, how much of it is late, and how much is not late yet. */}
        <KpiRail
          label="Payment totals"
          items={[
            {
              key: "outstanding",
              label: "Outstanding",
              value: summaryMoney(totalPending),
              hint: bookingCount(pendingPayments.length),
            },
            {
              key: "overdue",
              label: "Overdue",
              value: summaryMoney(totalOverdue),
              hint: bookingCount(overduePayments.length),
              tone: overduePayments.length > 0 ? "danger" : "default",
            },
            {
              key: "not-due",
              label: "Not yet due",
              value: summaryMoney(Math.max(0, totalPending - totalOverdue)),
              hint: bookingCount(notDueCount),
            },
          ]}
        />

        {/* Payment list: one surface, flat rows separated by hairlines */}
        <Card variant="flat" className="overflow-hidden">
          <div className="p-4 sm:p-6 sm:pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
            <h2 className="text-lg font-semibold">
              Outstanding payments
              <span className="ml-2 text-sm font-normal text-muted-foreground tabular-nums">{pendingPayments.length}</span>
            </h2>
            <Input
              placeholder="Search customer, booking ref, vehicle..."
              aria-label="Search outstanding payments"
              value={pendingSearch}
              onChange={(e) => { setPendingSearch(e.target.value); setVisibleCount(PAGE_SIZE); }}
              className="sm:w-72"
            />
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by due status">
            {([
              { key: 'all', label: 'All', count: pendingPayments.length },
              { key: 'overdue', label: 'Overdue', count: overduePayments.length },
              { key: 'not_due', label: 'Not yet due', count: notDueCount },
            ] as { key: DueFilter; label: string; count: number }[]).map((f) => (
              <Button
                key={f.key}
                type="button"
                size="sm"
                variant="outline"
                aria-pressed={dueFilter === f.key}
                onClick={() => { setDueFilter(f.key); setVisibleCount(PAGE_SIZE); }}
                className={`h-10 sm:h-9 tabular-nums ${dueFilter === f.key ? SELECTED_FILTER : ''}`}
              >
                {f.label} ({f.count})
              </Button>
            ))}
          </div>
          </div>

          {visiblePendingPayments.length === 0 ? (
            <div className="text-center py-12 px-4 border-t border-border/60 text-muted-foreground">
              <CheckCircle className={`w-12 h-12 mx-auto mb-3 opacity-50 ${pendingPayments.length === 0 ? 'text-success-text' : ''}`} />
              <p>
                {pendingPayments.length === 0
                  ? "All payments are up to date!"
                  : pendingSearch
                    ? "No matching payments"
                    : dueFilter === 'overdue'
                      ? "Nothing is overdue."
                      : "Nothing else is outstanding."}
              </p>
            </div>
          ) : (
            <div>
              {visiblePendingPayments.map((booking) => (
                <div
                  key={booking.id}
                  ref={(el) => { rowRefs.current[booking.id] = el; }}
                  className={`px-4 sm:px-6 py-4 border-t border-border/60 transition-colors ${
                    highlightedBookingId === booking.id
                      ? "ring-2 ring-inset ring-primary/40 bg-primary/5"
                      : ""
                  }`}
                >
                  <div className="flex items-start justify-between mb-3 gap-3">
                    <div className="min-w-0">
                      <button
                        type="button"
                        className="font-semibold text-left hover:text-primary transition-colors"
                        onClick={() => goToBookingDetails(booking.id)}
                      >
                        {booking.vehicle?.name || booking.vehicle_name || booking.booking_ref}
                        {booking.booking_ref && (
                          <span className="text-muted-foreground font-normal"> · {booking.booking_ref}</span>
                        )}
                      </button>
                      {booking.customer_id ? (
                        <button
                          type="button"
                          className="block text-left text-sm text-muted-foreground hover:text-primary transition-colors"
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
                          ? new Date(booking.payment_due_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
                          : new Date(booking.start_date).toLocaleDateString()}
                      </div>
                    </div>
                  </div>

                  {/* Hold info */}
                  {booking.activeHold && (
                    <p className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <Shield className="w-4 h-4 text-primary flex-shrink-0" aria-hidden />
                      <span className="font-medium text-primary">Authorization hold active</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {formatCurrency(Number(booking.activeHold.amount))} held on customer's card
                        {booking.activeHold.hold_expires_at && (
                          <> · Expires {new Date(booking.activeHold.hold_expires_at).toLocaleDateString()}</>
                        )}
                      </span>
                    </p>
                  )}

                  {/* Same order on every row: "View booking" on the left, the row's own action on the right. */}
                  <div className="flex gap-2 flex-wrap items-center">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-10 sm:h-9"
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
                          className="flex-1 sm:flex-none h-10 sm:h-9"
                        >
                          {holdActionLoading === booking.activeHold.stripe_payment_intent_id ? (
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          ) : (
                            <ShieldCheck className="w-4 h-4 mr-2" />
                          )}
                          Capture Hold
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleReleaseHold(booking.activeHold!.stripe_payment_intent_id!)}
                          disabled={holdActionLoading === booking.activeHold.stripe_payment_intent_id}
                          className="flex-1 sm:flex-none h-10 sm:h-9"
                        >
                          <ShieldX className="w-4 h-4 mr-2" />
                          Release Hold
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
                        className="flex-1 sm:flex-none h-10 sm:h-9"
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
                        className="flex-1 sm:flex-none h-10 sm:h-9"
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
                        className="flex-1 sm:flex-none h-10 sm:h-9"
                      >
                        <DollarSign className="w-4 h-4 mr-2" />
                        Collect Balance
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
                        className="flex-1 sm:flex-none h-10 sm:h-9"
                      >
                        <Undo2 className="w-4 h-4 mr-2" />
                        Issue Refund
                      </Button>
                    )}
                    </div>
                  </div>
                  {booking.isMarketplace && !booking.balancePaid && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {booking.status === 'payment_expired'
                        ? 'Payment window lapsed — re-approve to set a new deadline.'
                        : booking.status === 'pending_payment'
                          ? `Renter has the payment link${booking.payment_due_at ? ` · due ${new Date(booking.payment_due_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}`
                          : 'Awaiting your approval — approving emails the renter their payment link.'}
                    </p>
                  )}
                </div>

              ))}
              {remainingCount > 0 && (
                <div className="flex flex-col items-center gap-1 px-4 py-4 border-t border-border/60">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10"
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  >
                    Show {Math.min(PAGE_SIZE, remainingCount)} more
                  </Button>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    Showing {visiblePendingPayments.length} of {matchingPendingPayments.length}
                  </p>
                </div>
              )}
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
