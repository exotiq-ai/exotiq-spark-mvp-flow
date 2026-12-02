import { useState, useEffect, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  DollarSign, 
  Download, 
  Search, 
  TrendingUp, 
  Clock, 
  CheckCircle2,
  XCircle,
  CreditCard,
  Banknote,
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
import { useModuleNavigation } from "@/hooks/useModuleNavigation";
import { describeFunctionError } from "@/lib/functionError";
import { describeError } from "@/lib/describeError";
import { paymentTypeLabel, readStripeBalance, type StripeBalanceResponse } from "@/lib/vaultPayments";
import { cn } from "@/lib/utils";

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
  summary: {
    total_collected: number;
    balance_due: number;
    balance_due_count: number;
    outstanding?: OutstandingBooking[];
  };
}

interface OutstandingBooking {
  id: string;
  booking_ref: string | null;
  customer_name: string | null;
  customer_email: string | null;
  vehicle_name: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string | null;
  booking_source: string | null;
  payment_due_at: string | null;
  amount_due: number;
  total_value: number;
}

const PAGE_SIZE = 50;
const VISIBLE_OUTSTANDING = 6;

export const PaymentsSection = () => {
  const [loading, setLoading] = useState(true);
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
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [sendingLinkId, setSendingLinkId] = useState<string | null>(null);
  const { currentTeam } = useTeam();
  const { money } = useMoney();
  const { goToPayments, goToBookingDetails } = useModuleNavigation();
  const outstandingRef = useRef<HTMLDivElement | null>(null);

  const outstanding = balanceData?.summary.outstanding ?? [];

  const scrollToOutstanding = () => {
    outstandingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const sendPaymentLink = async (b: OutstandingBooking) => {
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

  const fetchPaymentData = async (search = debouncedQuery) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast.error("Please log in to view payments");
        return;
      }

      await fetchHistory({ search, offset: 0, append: false });

      // Fetch balance data
      const { data: balData, error: balError } = await supabase.functions.invoke(
        "stripe-get-balance"
      );

      if (balError) {
        console.error("Balance error:", balError);
        setBalanceError(await describeFunctionError(balError, "Could not load your balances."));
      } else if (balData) {
        setBalanceError(null);
        setBalanceData(balData);
      }
    } catch (error) {
      console.error("Error fetching payment data:", error);
      toast.error(describeError(error, "Could not load payment data"));
    } finally {
      setLoading(false);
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
    const statusConfig: Record<string, { variant: "default" | "secondary" | "destructive" | "outline"; icon: typeof CheckCircle2 }> = {
      succeeded: { variant: "default", icon: CheckCircle2 },
      completed: { variant: "default", icon: CheckCircle2 },
      pending: { variant: "secondary", icon: Clock },
      processing: { variant: "secondary", icon: Clock },
      failed: { variant: "destructive", icon: XCircle },
      canceled: { variant: "outline", icon: XCircle },
    };

    const config = statusConfig[status?.toLowerCase()] || { variant: "outline" as const, icon: Clock };
    const Icon = config.icon;

    return (
      <Badge variant={config.variant} className="gap-1">
        <Icon className="h-3 w-3" />
        {status}
      </Badge>
    );
  };

  // Search runs server-side across the whole team history; only the status
  // filter stays local since it applies to the already-returned page.
  const filteredLocalPayments = localPayments.filter(
    (payment) => statusFilter === "all" || payment.payment_status === statusFilter,
  );

  const hasMore = localPayments.length < localTotal;

  // The Stripe balance is shown only when Stripe answered. It is never estimated.
  const stripeBalance = readStripeBalance(balanceData?.balance);
  const summaryLoaded = !!balanceData;

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {balanceError && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2 text-sm">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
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

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
            <CardTitle className="text-sm font-medium">Available Balance</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
            {stripeBalance.unavailable ? (
              <StripeBalanceUnavailable
                showRetry={!balanceError}
                retrying={refreshing}
                onRetry={handleRefresh}
              />
            ) : (
              <>
                <div className="text-lg sm:text-2xl font-bold tabular-nums break-words">
                  {money(stripeBalance.available)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {stripeBalance.connected ? "Ready for payout" : "No Stripe account connected"}
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
            <CardTitle className="text-sm font-medium">Pending Balance</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
            {stripeBalance.unavailable ? (
              <StripeBalanceUnavailable showRetry={false} retrying={refreshing} onRetry={handleRefresh} />
            ) : (
              <>
                <div className="text-lg sm:text-2xl font-bold tabular-nums break-words">
                  {money(stripeBalance.pending)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {stripeBalance.connected ? "Processing payments" : "No Stripe account connected"}
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
            <CardTitle className="text-sm font-medium">Total Collected</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
            <div className="text-lg sm:text-2xl font-bold tabular-nums break-words">
              {summaryLoaded ? money(balanceData?.summary.total_collected || 0) : "—"}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {summaryLoaded ? "All time, paid to you" : "Not loaded"}
            </p>
          </CardContent>
        </Card>

        <Card
          role="button"
          tabIndex={0}
          onClick={scrollToOutstanding}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); scrollToOutstanding(); } }}
          className="cursor-pointer transition-colors hover:border-primary/40 hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
            <CardTitle className="text-sm font-medium">Balance Due</CardTitle>
            <Banknote className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
            <div className="text-lg sm:text-2xl font-bold tabular-nums break-words">
              {summaryLoaded ? money(balanceData?.summary.balance_due || 0) : "—"}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {summaryLoaded ? `${balanceData?.summary.balance_due_count || 0} open bookings` : "Not loaded"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Awaiting payment — who still owes money, straight from the tile above */}
      <Card ref={outstandingRef}>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <Banknote className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
              Awaiting payment
            </CardTitle>
            {outstanding.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => goToPayments()}>
                View all {outstanding.length > VISIBLE_OUTSTANDING ? `(${outstanding.length})` : ""}
                <ArrowUpRight className="h-4 w-4 ml-1" />
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {!summaryLoaded ? (
            <div className="text-center py-8 text-muted-foreground">
              <AlertCircle className="h-10 w-10 mx-auto mb-2 opacity-50" aria-hidden="true" />
              <p className="text-sm">Open balances could not be loaded.</p>
            </div>
          ) : outstanding.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <CheckCircle2 className="h-10 w-10 mx-auto mb-2 opacity-50 text-success" aria-hidden="true" />
              <p className="text-sm">Every open booking is paid up.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {outstanding.slice(0, VISIBLE_OUTSTANDING).map((b) => {
                const isMarketplace = b.booking_source === "marketplace";
                return (
                  <div
                    key={b.id}
                    className="flex flex-col gap-3 p-3 rounded-lg border border-border/60 hover:border-primary/30 transition-colors md:flex-row md:items-center md:justify-between"
                  >
                    <button
                      type="button"
                      onClick={() => goToBookingDetails(b.id)}
                      className="text-left min-w-0 flex-1"
                    >
                      <p className="font-medium truncate">
                        {b.customer_name || "Renter"}
                        {b.booking_ref ? <span className="text-muted-foreground font-normal"> · {b.booking_ref}</span> : null}
                      </p>
                      <p className="text-sm text-muted-foreground truncate">
                        {b.vehicle_name || "Vehicle"}
                        {b.start_date ? ` · ${format(new Date(b.start_date), "MMM d")}` : ""}
                        {b.end_date ? ` – ${format(new Date(b.end_date), "MMM d, yyyy")}` : ""}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {isMarketplace ? "Collected automatically from the renter's card" : "You collect this (not charged by card)"}
                      </p>
                    </button>
                    <div className="flex flex-wrap items-center gap-2 md:justify-end">
                      <div className="mr-1">
                        <div className="text-base font-semibold tabular-nums">{money(b.amount_due)}</div>
                        <div className="text-xs text-muted-foreground">of {money(b.total_value)}</div>
                      </div>
                      {isMarketplace ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="min-h-10 sm:min-h-9"
                          disabled={sendingLinkId === b.id}
                          onClick={() => sendPaymentLink(b)}
                        >
                          {sendingLinkId === b.id ? "Sending..." : "Send payment link"}
                        </Button>
                      ) : (
                        <Button variant="outline" size="sm" className="min-h-10 sm:min-h-9" onClick={() => goToPayments(b.id)}>
                          Record payment
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Upcoming Payouts */}
      {balanceData?.payouts && balanceData.payouts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <ArrowUpRight className="h-5 w-5 text-success" aria-hidden="true" />
              Upcoming Payouts
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {balanceData.payouts.slice(0, 3).map((payout) => (
                <div key={payout.id} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                  <div>
                    <p className="font-medium">{money(payout.amount)}</p>
                    <p className="text-sm text-muted-foreground">
                      Arriving {format(new Date(payout.arrival_date), "MMM d, yyyy")}
                    </p>
                  </div>
                  {getStatusBadge(payout.status)}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}


      {/* Payment History */}
      <Card>
        <CardHeader>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <CreditCard className="h-5 w-5" />
              Payment History
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 md:w-64">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  aria-label="Search payment history"
                  placeholder="Search name, email, booking ref, vehicle..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-32" aria-label="Filter by payment status">
                  <Filter className="h-4 w-4 mr-2" />
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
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
              <Button onClick={() => setExportDialogOpen(true)}>
                <Download className="h-4 w-4 mr-2" />
                Export
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {historyError ? (
            <div role="alert" className="text-center py-12">
              <AlertCircle className="h-12 w-12 mx-auto mb-4 text-destructive opacity-70" aria-hidden="true" />
              <p className="font-medium">The payment history could not be loaded</p>
              <p className="text-sm text-muted-foreground">{historyError}</p>
              <Button variant="outline" className="mt-4 min-h-10" onClick={handleRefresh} disabled={refreshing}>
                <RefreshCw className={cn("mr-2 h-4 w-4", refreshing && "animate-spin")} aria-hidden="true" />
                Try again
              </Button>
            </div>
          ) : filteredLocalPayments.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <CreditCard className="h-12 w-12 mx-auto mb-4 opacity-50" aria-hidden="true" />
              <p>No payments found</p>
              <p className="text-sm">
                {debouncedQuery || statusFilter !== "all"
                  ? "Nothing matches this search or filter"
                  : "Payments will appear here once you start collecting"}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLocalPayments.map((payment) => {
                // The Exotiq charge of a marketplace booking is listed so the booking adds up to what the
                // renter paid, but it is Exotiq's revenue, not the operator's: named and muted.
                const type = paymentTypeLabel(payment.payment_type);
                const vehicle = [payment.bookings?.vehicles?.make, payment.bookings?.vehicles?.model]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <div
                    key={payment.id}
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4 border rounded-lg transition-colors",
                      type.exotiqFee ? "bg-muted/30 text-muted-foreground" : "hover:bg-muted/50",
                    )}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                      <div
                        className={cn(
                          "h-10 w-10 shrink-0 rounded-full flex items-center justify-center",
                          type.exotiqFee ? "bg-muted" : "bg-primary/10",
                        )}
                      >
                        <DollarSign
                          className={cn("h-5 w-5", type.exotiqFee ? "text-muted-foreground" : "text-primary")}
                          aria-hidden="true"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className={cn("truncate", type.exotiqFee ? "font-normal" : "font-medium")}>
                          {payment.bookings?.customer_name || "Unknown Customer"}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {vehicle ? `${vehicle} • ` : ""}
                          {type.label}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 sm:gap-4">
                      <div className="text-right">
                        <p className={cn("tabular-nums", type.exotiqFee ? "font-normal" : "font-semibold")}>
                          {money(payment.amount || 0)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {payment.created_at ? format(new Date(payment.created_at), "MMM d, yyyy") : "N/A"}
                        </p>
                      </div>
                      {getStatusBadge(payment.payment_status || "pending")}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {hasMore && !historyError && (
            <div className="flex justify-center pt-4">
              <Button variant="outline" onClick={handleLoadMore} disabled={searching}>
                {searching ? "Loading..." : `Load more (${localTotal - localPayments.length} left)`}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <PaymentExportDialog
        open={exportDialogOpen}
        onOpenChange={setExportDialogOpen}
      />
    </div>
  );
};

/** Shown in place of a Stripe balance that could not be read. A balance is never estimated. */
const StripeBalanceUnavailable = ({
  showRetry,
  retrying,
  onRetry,
}: {
  showRetry: boolean;
  retrying: boolean;
  onRetry: () => void;
}) => (
  <div>
    <div className="text-base font-semibold text-muted-foreground">Unavailable</div>
    <p className="text-xs text-muted-foreground mt-1">Stripe balance unavailable</p>
    {showRetry && (
      <Button
        variant="outline"
        size="sm"
        className="mt-2 min-h-10 sm:min-h-9"
        onClick={onRetry}
        disabled={retrying}
      >
        <RefreshCw className={cn("mr-2 h-4 w-4", retrying && "animate-spin")} aria-hidden="true" />
        Retry
      </Button>
    )}
  </div>
);
