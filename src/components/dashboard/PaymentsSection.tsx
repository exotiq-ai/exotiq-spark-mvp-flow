import { useState, useEffect, useMemo, useRef } from "react";
import { KpiRail } from "@/components/common/KpiRail";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { SkeletonStatsRow } from "@/components/ui/skeleton-specialized";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/common/EmptyState";
import { 
  Download, 
  Search, 
  Clock, 
  CheckCircle2,
  XCircle,
  CreditCard,
  ArrowUpRight,
  Filter,
  RefreshCw,
  AlertCircle
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { format } from "date-fns";
import { PaymentExportDialog } from "@/components/dialogs/PaymentExportDialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTeam } from "@/contexts/TeamContext";
import { useMoney } from "@/hooks/useMoney";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { vaultBalanceDue, type AwaitingPaymentRow } from "@/lib/vaultBalanceDue";
import { useModuleNavigation } from "@/hooks/useModuleNavigation";
import { describeFunctionError } from "@/lib/functionError";
import { describeError } from "@/lib/describeError";
import {
  filterPaymentHistory,
  paymentHistoryFilterFromUrl,
  paymentStatusBadge,
  paymentTypeLabel,
  owedOfTotalLine,
  readStripeBalance,
  type PaymentHistoryFilter,
  type StripeBalanceResponse,
} from "@/lib/vaultPayments";
import { cn } from "@/lib/utils";
import { formatDayRange } from "@/lib/statusLabels";
import { InlineList } from "@/components/common/InlineList";
import {
  SECTION_CARD,
  SECTION_CARD_EMPTY,
  SECTION_CARD_HEADER,
  SECTION_CARD_INSET,
  SECTION_CARD_LIST,
} from "@/lib/homeSurface";

interface StripePayment {
  id: string;
  amount: number;
  currency: string;
  status: string;
  created: string;
  description: string;
  customer_email: string | null;
  customer_name: string | null;
  payment_method: string;
  receipt_url: string | null;
}

interface LocalPayment {
  id: string;
  amount: number;
  payment_type: string;
  payment_method: string | null;
  payment_status: string | null;
  transaction_date: string | null;
  created_at: string | null;
  notes: string | null;
  bookings: {
    customer_name: string;
    customer_email: string | null;
    vehicle_id: string;
    vehicles: { name: string; make: string; model: string } | null;
  } | null;
}

interface BalanceData {
  balance: StripeBalanceResponse;
  payouts: Array<{
    id: string;
    amount: number;
    currency: string;
    status: string;
    arrival_date: string;
    created: string;
    description: string;
    method: string;
  }>;
  // The function also sends its own balance_due / outstanding; they are not read (see balanceDue below).
  summary: {
    total_collected: number;
  };
}

const PAGE_SIZE = 50;
const VISIBLE_OUTSTANDING = 6;

export const PaymentsSection = () => {
  // Each part loads on its own: the history does not wait for the Stripe balance, nor the other way round
  // (round 5, fable-B R5-1). Both requests start together.
  const [balanceLoading, setBalanceLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [stripePayments, setStripePayments] = useState<StripePayment[]>([]);
  const [localPayments, setLocalPayments] = useState<LocalPayment[]>([]);
  const [localTotal, setLocalTotal] = useState(0);
  const [balanceData, setBalanceData] = useState<BalanceData | null>(null);
  // A failed request is an error state with a retry, never an empty state or a zero.
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  // Pulse's "Unpaid payment requests" row links here with ?filter=requests, so the list opens on those rows.
  // Read once from the address on arrival (the section is also rendered outside a router, in tests).
  const [statusFilter, setStatusFilter] = useState<PaymentHistoryFilter>(() =>
    paymentHistoryFilterFromUrl(typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("filter")),
  );
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [sendingLinkId, setSendingLinkId] = useState<string | null>(null);
  const { currentTeam } = useTeam();
  const { money } = useMoney();
  const { goToPayments, goToBookingDetails } = useModuleNavigation();
  const outstandingRef = useRef<HTMLElement | null>(null);

  // What the operator is owed: the one rule (src/lib/outstandingBalances.ts) on the same rows Home's
  // "N balances outstanding" and Bookings → Payments read, so the three agree. A car that is out still owes;
  // an unapproved request does not. The Stripe balance and "Total collected" still come from stripe-get-balance.
  const fleet = useLocationFilteredFleet();
  // "Try again" after a failed first load clears the error and refreshes in the background (FleetContext keeps
  // `loading` false), so with nothing loaded yet the section read "$0 · 0 open bookings" and "paid up" until the
  // retry ended. It is loading until then.
  const [retryingFleet, setRetryingFleet] = useState(false);
  const fleetLoading = !!fleet.loading || retryingFleet;
  // A failed refresh keeps the rows already loaded (as Home does); only a load that left nothing is an error.
  const fleetError = fleet.error && (fleet.bookings ?? []).length === 0 ? fleet.error : null;
  const retryFleet = async () => {
    setRetryingFleet(true);
    try {
      await fleet.refreshData(true);
    } finally {
      setRetryingFleet(false);
    }
  };
  // Balance due and Awaiting payment follow the header's location; the Stripe balance, "Total collected" and
  // the history are the whole team's. With a location chosen, Balance due says which.
  const owedScope = !fleet.isAllLocations && fleet.currentLocation?.name ? ` at ${fleet.currentLocation.name}` : "";
  const balanceDue = useMemo(
    () => vaultBalanceDue(fleet.bookings ?? [], fleet.payments ?? [], fleet.vehicles ?? []),
    [fleet.bookings, fleet.payments, fleet.vehicles],
  );
  const outstanding = balanceDue.rows;

  const scrollToOutstanding = () => {
    outstandingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const sendPaymentLink = async (b: AwaitingPaymentRow) => {
    setSendingLinkId(b.id);
    try {
      const { data, error } = await supabase.functions.invoke("rent-resend-payment-link", {
        body: { booking_id: b.id },
      });
      if (error) throw new Error(await describeFunctionError(error));
      toast.success(`Payment link emailed to ${data?.sent_to || b.customer_email || "the renter"}`);
    } catch (e) {
      toast.error(describeError(e, "Could not send payment link"));
    } finally {
      setSendingLinkId(null);
    }
  };

  // Server-side search: the history lives in the database, not in the first
  // page of results, so the query goes to the backend rather than filtering
  // whatever happened to be loaded.
  const fetchHistory = async (opts: { search: string; offset: number; append: boolean }) => {
    const { data, error } = await supabase.functions.invoke("stripe-payment-history", {
      body: {
        limit: PAGE_SIZE,
        offset: opts.offset,
        search: opts.search,
        team_id: currentTeam?.id,
      },
    });
    if (error) {
      console.error("Payment history error:", error);
      setHistoryError(await describeFunctionError(error, "Could not load the payment history."));
      return;
    }
    setHistoryError(null);
    if (!data) return;
    setStripePayments(data.stripe_payments || []);
    setLocalPayments((prev) =>
      opts.append ? [...prev, ...(data.local_payments || [])] : (data.local_payments || []),
    );
    setLocalTotal(data.local_total ?? (data.local_payments?.length || 0));
  };

  const fetchBalance = async () => {
    const { data: balData, error: balError } = await supabase.functions.invoke("stripe-get-balance");
    if (balError) {
      console.error("Balance error:", balError);
      setBalanceError(await describeFunctionError(balError, "Could not load your balances."));
    } else if (balData) {
      setBalanceError(null);
      setBalanceData(balData);
    }
  };

  const fetchPaymentData = async (search = debouncedQuery) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast.error("Please log in to view payments");
        return;
      }
      // Started together; each part is drawn as soon as its own answer is in.
      const settle = (work: Promise<void>, done: () => void) =>
        work
          .catch((error) => {
            console.error("Error fetching payment data:", error);
            toast.error(describeError(error, "Could not load payment data"));
          })
          .finally(done);
      await Promise.all([
        settle(fetchHistory({ search, offset: 0, append: false }), () => setHistoryLoading(false)),
        settle(fetchBalance(), () => setBalanceLoading(false)),
      ]);
    } catch (error) {
      console.error("Error fetching payment data:", error);
      toast.error(describeError(error, "Could not load payment data"));
    } finally {
      setBalanceLoading(false);
      setHistoryLoading(false);
      setRefreshing(false);
      setSearching(false);
    }
  };

  useEffect(() => {
    fetchPaymentData("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTeam?.id]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 350);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setSearching(true);
    fetchHistory({ search: debouncedQuery, offset: 0, append: false }).finally(() =>
      setSearching(false),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery]);

  const handleLoadMore = async () => {
    setSearching(true);
    await fetchHistory({ search: debouncedQuery, offset: localPayments.length, append: true });
    setSearching(false);
  };

  const handleRefresh = () => {
    setRefreshing(true);
    fetchPaymentData();
  };

  const getStatusBadge = (status: string) => {
    const { label, variant } = paymentStatusBadge(status);
    const Icon = variant === "success" ? CheckCircle2 : variant === "destructive" ? XCircle : Clock;

    return (
      <Badge variant={variant} className="gap-1">
        <Icon className="h-3 w-3" aria-hidden="true" />
        {label}
      </Badge>
    );
  };

  // Search runs server-side across the whole team history; only the status
  // filter stays local since it applies to the already-returned page.
  const filteredLocalPayments = filterPaymentHistory(localPayments, statusFilter);

  const hasMore = localPayments.length < localTotal;

  // The Stripe balance is shown only when Stripe answered. It is never estimated.
  const stripeBalance = readStripeBalance(balanceData?.balance);
  const summaryLoaded = !!balanceData;
  // The rail waits for the balance call, the history for its own; what is owed is read from the fleet data.
  const balancePending = balanceLoading && !balanceData && !balanceError;
  const owedReady = !fleetLoading && !fleetError;

  return (
    <div className="space-y-6">
      {balanceError && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2 text-sm">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive-text" aria-hidden="true" />
            <div>
              <p className="font-medium text-foreground">Your balances could not be loaded</p>
              <p className="text-muted-foreground">{balanceError}</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={refreshing} className="min-h-10 shrink-0">
            <RefreshCw className={cn("mr-2 h-4 w-4", refreshing && "animate-spin")} aria-hidden="true" />
            Try again
          </Button>
        </div>
      )}

      {/* Balances and totals: one rail. A Stripe balance that could not be read shows a dash, never a number. */}
      <div className="border-b border-border pb-4">
        {balancePending ? (
          <div role="status" aria-label="Loading payment totals">
            <SkeletonStatsRow count={4} />
          </div>
        ) : (
        <KpiRail
          label="Payment totals"
          items={[
            stripeBalance.unavailable
              ? { key: "available", label: "Available balance", value: <BalanceUnavailable />, hint: STRIPE_UNAVAILABLE }
              : {
                  key: "available",
                  label: "Available balance",
                  value: money(stripeBalance.available),
                  hint: stripeBalance.connected ? "Ready for payout" : "No Stripe account connected",
                },
            stripeBalance.unavailable
              ? { key: "pending", label: "Pending balance", value: <BalanceUnavailable />, hint: STRIPE_UNAVAILABLE }
              : {
                  key: "pending",
                  label: "Pending balance",
                  value: money(stripeBalance.pending),
                  hint: stripeBalance.connected ? "Processing payments" : "No Stripe account connected",
                },
            {
              key: "collected",
              label: "Total collected",
              value: summaryLoaded ? money(balanceData?.summary.total_collected || 0) : "—",
              hint: summaryLoaded ? "All time, paid to you" : "Not loaded",
            },
            {
              key: "balance-due",
              label: "Balance due",
              value: owedReady ? money(balanceDue.total) : "—",
              hint: owedReady
                ? `${balanceDue.count} open ${balanceDue.count === 1 ? "booking" : "bookings"}${owedScope}`
                : fleetLoading
                  ? "Loading"
                  : "Not loaded",
              // Leads to the list of who owes it, just below.
              onClick: scrollToOutstanding,
            },
          ]}
        />
        )}
        {!balancePending && stripeBalance.unavailable && !balanceError && (
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>Stripe did not answer, so no balance is shown. Nothing here is estimated.</span>
            <Button
              variant="outline"
              size="sm"
              className="min-h-10 lg:min-h-9"
              onClick={handleRefresh}
              disabled={refreshing}
            >
              <RefreshCw className={cn("mr-2 h-4 w-4", refreshing && "animate-spin")} aria-hidden="true" />
              Retry
            </Button>
          </p>
        )}
      </div>

      {/* Awaiting payment — who still owes money, straight from the figure above. One card: the title and
          View all in its header, the bookings as hairline rows on its inset (round 16, cards). */}
      <section ref={outstandingRef} aria-labelledby="vault-awaiting-heading" className={SECTION_CARD}>
        <div className={SECTION_CARD_HEADER}>
          <h2 id="vault-awaiting-heading" className="text-lg font-semibold">Awaiting payment</h2>
          {/* The ghost button reaches into the card's inset so its words end where the rows' amounts do, and the
              title and "View all (455)" still share one line at 375 px. */}
          {outstanding.length > 0 && (
            <Button variant="ghost" size="sm" className="-mr-2 ml-auto min-h-10 px-2 lg:min-h-9" onClick={() => goToPayments()}>
              View all {outstanding.length > VISIBLE_OUTSTANDING ? `(${outstanding.length})` : ""}
              <ArrowUpRight className="h-4 w-4 ml-1" aria-hidden="true" />
            </Button>
          )}
        </div>
        {fleetLoading ? (
          <CardRowsSkeleton rows={3} label="Loading open balances" />
        ) : fleetError ? (
          <EmptyState
            variant="inline"
            icon={AlertCircle}
            title="Open balances could not be loaded"
            description="Nothing is shown rather than a guess."
            action={fleet.refreshData ? { label: "Try again", onClick: () => void retryFleet(), variant: "outline" } : undefined}
          />
        ) : outstanding.length === 0 ? (
          // An empty card keeps its header, with one muted line.
          <p className={SECTION_CARD_EMPTY}>
            Nothing awaiting payment. Every open booking is paid up.
          </p>
        ) : (
          <ul className={SECTION_CARD_LIST}>
            {outstanding.slice(0, VISIBLE_OUTSTANDING).map((b) => {
              const isMarketplace = b.booking_source === "marketplace";
              // rent-resend-payment-link accepts only a booking awaiting payment (as on Bookings → Payments).
              // A marketplace booking is never recorded by hand: that would bypass Exotiq's charge.
              const canSendLink = isMarketplace && b.status === "pending_payment";
              return (
                <li
                  key={b.id}
                  className={cn("flex flex-col gap-3 py-3 md:flex-row md:items-center md:justify-between", SECTION_CARD_INSET)}
                >
                  <button
                    type="button"
                    onClick={() => goToBookingDetails(b.id)}
                    className="text-left min-w-0 flex-1 rounded-md hover:text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <InlineList
                      className="row-title text-sm"
                      items={[
                        b.customer_name || "Renter",
                        b.booking_ref && <span className="font-normal text-muted-foreground">{b.booking_ref}</span>,
                      ]}
                    />
                    <InlineList
                      className="text-sm text-muted-foreground"
                      items={[b.vehicle_name || "Vehicle", b.start_date && formatDayRange(b.start_date, b.end_date)]}
                    />
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {isMarketplace ? "Collected automatically from the renter's card" : "You collect this (not charged by card)"}
                    </p>
                  </button>
                  <div className="flex flex-wrap items-center gap-3 md:justify-end">
                    <div className="md:text-right">
                      <div className="text-base font-semibold tabular-nums">{money(b.amount_due)}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">{owedOfTotalLine(b.amount_due, b.total_value, money)}</div>
                    </div>
                    {canSendLink ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-10 lg:min-h-9"
                        disabled={sendingLinkId === b.id}
                        onClick={() => sendPaymentLink(b)}
                      >
                        {sendingLinkId === b.id ? "Sending..." : "Send payment link"}
                      </Button>
                    ) : !isMarketplace ? (
                      <Button variant="outline" size="sm" className="min-h-10 lg:min-h-9" onClick={() => goToPayments(b.id)}>
                        Record payment
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Upcoming payouts */}
      {balanceData?.payouts && balanceData.payouts.length > 0 && (
        <section aria-labelledby="vault-payouts-heading" className={SECTION_CARD}>
          <div className={SECTION_CARD_HEADER}>
            <h2 id="vault-payouts-heading" className="text-lg font-semibold">Upcoming payouts</h2>
          </div>
          <ul className={SECTION_CARD_LIST}>
            {balanceData.payouts.slice(0, 3).map((payout) => (
              <li key={payout.id} className={cn("flex items-center justify-between gap-3 py-3", SECTION_CARD_INSET)}>
                <div>
                  <p className="font-medium tabular-nums">{money(payout.amount)}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    Arriving {format(new Date(payout.arrival_date), "MMM d, yyyy")}
                  </p>
                </div>
                {getStatusBadge(payout.status)}
              </li>
            ))}
          </ul>
        </section>
      )}


      {/* Payment history: one card, the search, filter, refresh and Export in its header (round 16, cards). */}
      <section aria-labelledby="vault-history-heading" className={SECTION_CARD}>
        {/* The shared header's spacing. The heading sits beside the controls only from lg (at 768 it wrapped to
            "Payment / history"), and there the controls shrink beside it rather than wrap under it. */}
        <div className={cn(SECTION_CARD_HEADER, "flex-col flex-nowrap items-stretch justify-between gap-4 lg:flex-row lg:items-center")}>
          <h2 id="vault-history-heading" className="whitespace-nowrap text-lg font-semibold">Payment history</h2>
          <div className="flex flex-wrap gap-2">
            {/* Full width on a phone. The placeholder is short ("Search payments"; the field's name says what it
                searches), so it is never cut beside the filter and buttons (round 5, sonnet-B R5-1, opus-B R5-10). */}
            <div className="relative basis-full sm:w-64 sm:flex-1 sm:basis-auto">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <Input
                aria-label="Search payment history"
                placeholder="Search payments"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(paymentHistoryFilterFromUrl(v))}>
              <SelectTrigger className="w-44" aria-label="Filter by payment status">
                <Filter className="h-4 w-4 mr-2" aria-hidden="true" />
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="requests">Unpaid requests</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="icon"
              onClick={handleRefresh}
              disabled={refreshing}
              aria-label="Refresh payments"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
            </Button>
            {/* Outline: exporting is not the main thing to do on this screen. */}
            <Button variant="outline" onClick={() => setExportDialogOpen(true)}>
              <Download className="h-4 w-4 mr-2" aria-hidden="true" />
              Export
            </Button>
          </div>
        </div>
        {historyLoading ? (
          <CardRowsSkeleton rows={6} label="Loading payment history" />
        ) : historyError ? (
          <div role="alert">
            <EmptyState
              variant="inline"
              icon={AlertCircle}
              title="The payment history could not be loaded"
              description={historyError}
              action={{ label: "Try again", onClick: handleRefresh, variant: "outline" }}
            />
          </div>
        ) : filteredLocalPayments.length === 0 ? (
          <p className={SECTION_CARD_EMPTY}>
            {debouncedQuery || statusFilter !== "all"
              ? "No payments found. Nothing matches this search or filter."
              : "No payments found. Payments will appear here once you start collecting."}
          </p>
        ) : (
          <ul className={SECTION_CARD_LIST}>
            {filteredLocalPayments.map((payment) => {
              // The Exotiq charge of a marketplace booking is listed so the booking adds up to what the
              // renter paid, but it is Exotiq's revenue, not the operator's: named and muted.
              const type = paymentTypeLabel(payment.payment_type);
              const vehicle = [payment.bookings?.vehicles?.make, payment.bookings?.vehicles?.model]
                .filter(Boolean)
                .join(" ");
              return (
                // No fill on an Exotiq charge: the muted text, the regular weight and "Exotiq charge, not your
                // revenue" mark it (a faint band on the grey page read as a stray selection).
                <li
                  key={payment.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3",
                    SECTION_CARD_INSET,
                    type.exotiqFee && "text-muted-foreground",
                  )}
                >
                  {/* Phone: who and what take the full width (so "Exotiq charge, not your revenue" reads
                      on one or two lines); the amount, date and status sit on a second line. From sm the
                      two blocks share one line again. */}
                  <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                    <p className={cn("row-title text-sm [overflow-wrap:anywhere] sm:truncate", type.exotiqFee && "font-normal")}>
                      {payment.bookings?.customer_name || "Unknown customer"}
                    </p>
                    <InlineList className="text-sm text-muted-foreground" items={[vehicle, type.label]} />
                  </div>
                  <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end sm:gap-4">
                    <div className="flex items-baseline gap-2 sm:block sm:text-right">
                      <p className={cn("text-sm tabular-nums", type.exotiqFee ? "font-normal" : "font-semibold")}>
                        {money(payment.amount || 0)}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {payment.created_at ? format(new Date(payment.created_at), "MMM d, yyyy") : "No date"}
                      </p>
                    </div>
                    {getStatusBadge(payment.payment_status || "pending")}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {hasMore && !historyError && !historyLoading && (
          <div className={cn("flex justify-center border-t border-border/60 py-3", SECTION_CARD_INSET)}>
            <Button variant="outline" className="min-h-10" onClick={handleLoadMore} disabled={searching}>
              {searching ? "Loading..." : `Load more (${localTotal - localPayments.length} left)`}
            </Button>
          </div>
        )}
      </section>

      <PaymentExportDialog
        open={exportDialogOpen}
        onOpenChange={setExportDialogOpen}
      />
    </div>
  );
};

const STRIPE_UNAVAILABLE = "Stripe balance unavailable";

/**
 * Rows still loading inside a card: the card's inset and its soft hairlines, in the shape of the rows to come.
 * (The shared module skeleton is drawn for a list on the page, edge to edge with full-strength rules.)
 */
const CardRowsSkeleton = ({ rows, label }: { rows: number; label: string }) => (
  <div role="status" aria-label={label} className={SECTION_CARD_LIST}>
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} aria-hidden="true" className={cn("flex items-center justify-between gap-4 py-3", SECTION_CARD_INSET)}>
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-4 w-48 max-w-full animate-pulse-soft" style={{ animationDelay: `${i * 0.05}s` }} />
          <Skeleton className="h-3 w-32 max-w-full animate-pulse-soft" style={{ animationDelay: `${i * 0.05 + 0.1}s` }} />
        </div>
        <Skeleton className="h-4 w-16 animate-pulse-soft" style={{ animationDelay: `${i * 0.05 + 0.15}s` }} />
      </div>
    ))}
  </div>
);

/** Shown in place of a Stripe balance that could not be read. A balance is never estimated, so there is no digit here. */
const BalanceUnavailable = () => (
  <span className="text-muted-foreground">
    <span aria-hidden="true">—</span>
    <span className="sr-only">Unavailable</span>
  </span>
);
