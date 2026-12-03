import { createContext, createElement, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { useMarginFilters } from "./MarginFiltersContext";
import { operatorPayments } from "@/lib/paymentLegs";
import { describeError } from "@/lib/describeError";

export interface FilteredBooking {
  id: string;
  vehicle_id: string | null;
  total_value: number;
  platform_fee_amount: number;
  booking_source: string | null;
  status: string;
  start_date: string;
  end_date: string;
  customer_name: string;
  booking_ref: string | null;
}

export interface FilteredPayment {
  id: string;
  booking_id: string | null;
  amount: number;
  payment_type: string | null;
  payment_status: string | null;
  transaction_date: string | null;
  created_at: string;
}

// The money rules live in src/lib/marginSummary.ts (pure, tested); re-exported here for the margin components.
export {
  REVENUE_EXCLUDED_STATUSES,
  countsForRevenue,
  sumCollected,
  sumRefunds,
  sumGross,
  sumPlatformFees,
  sumVehicleExpenses,
  sumOverhead,
  sumPendingPayouts,
  sumPartnerPayouts,
} from "@/lib/marginSummary";

export interface FilteredExpense {
  id: string;
  vehicle_id: string | null;
  location_id: string | null;
  expense_type: string;
  amount: number;
  expense_date: string;
  source_module: string;
  is_reimbursable: boolean | null;
  reimbursed_amount: number | null;
}

export interface FilteredPayout {
  id: string;
  vehicle_id: string | null;
  partner_id: string;
  status: string;
  net_to_partner: number;
  paid_at: string | null;
  created_at: string;
}

interface State {
  loading: boolean;
  /**
   * A read that failed, in plain words (describeError). While it is set the figures are not shown: a failed
   * load must never look like an empty period ("$0.00 · No activity").
   */
  error: string | null;
  /** Run the reads again (the Retry button). */
  reload: () => void;
  bookings: FilteredBooking[];
  payments: FilteredPayment[];
  expenses: FilteredExpense[];
  /** Partner payouts created inside the selected period. Only these count against the period's P&L. */
  payouts: FilteredPayout[];
  /** Every pending or scheduled payout, whatever its date: an obligation to show, never part of a period's net. */
  pendingPayouts: FilteredPayout[];
  vehicleLocationMap: Record<string, string | null>;
}

// Drive Exotiq matches either canonical value
const sourceMatches = (s: string | null, picked: string[]) => {
  if (picked.length === 0) return true;
  const normalized = s === "drive_exotiq" ? "marketplace" : (s || "direct");
  const pickedNorm = picked.map((p) => (p === "drive_exotiq" ? "marketplace" : p));
  return pickedNorm.includes(normalized);
};

const LOAD_FALLBACK = "Margin could not load this period's figures. Check your connection and try again.";

/** The reads behind every Margin figure, run once per filter state. `enabled` lets a provider-less caller fetch. */
function useMarginDataFetch(enabled: boolean): State {
  const { currentTeam } = useTeam();
  const f = useMarginFilters();
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const [state, setState] = useState<Omit<State, "reload">>({
    loading: true,
    error: null,
    bookings: [],
    payments: [],
    expenses: [],
    payouts: [],
    pendingPayouts: [],
    vehicleLocationMap: {},
  });

  useEffect(() => {
    if (!enabled || !currentTeam?.id) return;
    let cancelled = false;
    (async () => {
      setState((s) => ({ ...s, loading: true, error: null }));
      const startIso = f.start.toISOString();
      const endIso = f.end.toISOString();
      const startDay = startIso.slice(0, 10);
      const endDay = endIso.slice(0, 10);

      const [vehRes, bRes, expRes, payoutRes, pendingPayoutRes] = await Promise.all([
        supabase.from("vehicles").select("id, location_id").eq("team_id", currentTeam.id),
        // Overlap-based booking window: a booking counts if any portion falls in [start, end]
        supabase
          .from("bookings")
          .select("id, vehicle_id, total_value, platform_fee_amount, booking_source, status, start_date, end_date, customer_name, booking_ref, payment_stripe_mode")
          .eq("team_id", currentTeam.id)
          .lte("start_date", endIso)
          .gte("end_date", startIso)
          // M6a: exclude sandbox test-mode payment rows from ledger/margin views
          .or("payment_stripe_mode.is.null,payment_stripe_mode.neq.test"),
        supabase
          .from("vehicle_expenses")
          .select("id, vehicle_id, location_id, expense_type, amount, expense_date, source_module, is_reimbursable, reimbursed_amount, status")
          .eq("team_id", currentTeam.id)
          .eq("status", "confirmed")
          .gte("expense_date", startDay)
          .lte("expense_date", endDay),
        // Payouts created within the window (the only ones that count against this period's net)
        supabase
          .from("partner_payouts")
          .select("id, vehicle_id, partner_id, status, net_to_partner, paid_at, created_at")
          .eq("team_id", currentTeam.id)
          .gte("created_at", startIso)
          .lte("created_at", endIso),
        // Pending obligations are timeless — surface any pending/scheduled payout for the team.
        // They are kept apart from the in-window list so they never leak into a period's P&L.
        supabase
          .from("partner_payouts")
          .select("id, vehicle_id, partner_id, status, net_to_partner, paid_at, created_at")
          .eq("team_id", currentTeam.id)
          .in("status", ["pending", "scheduled"]),
      ]);
      if (cancelled) return;

      const firstError = [vehRes, bRes, expRes, payoutRes, pendingPayoutRes].find((r) => r.error)?.error;
      if (firstError) {
        setState((s) => ({ ...s, loading: false, error: describeError(firstError, LOAD_FALLBACK) }));
        return;
      }

      const vehicleLocationMap: Record<string, string | null> = {};
      ((vehRes.data || []) as { id: string; location_id: string | null }[]).forEach((v) => {
        vehicleLocationMap[v.id] = v.location_id;
      });

      // Apply client-side filters
      let bookings = (bRes.data || []) as unknown as FilteredBooking[];
      bookings = bookings.filter((b) => {
        if (f.vehicleIds.length && (!b.vehicle_id || !f.vehicleIds.includes(b.vehicle_id))) return false;
        if (f.locationIds.length) {
          const loc = b.vehicle_id ? vehicleLocationMap[b.vehicle_id] : null;
          if (!loc || !f.locationIds.includes(loc)) return false;
        }
        if (!sourceMatches(b.booking_source, f.sources)) return false;
        return true;
      });

      // Payments for filtered bookings, restricted to transactions within the window
      const bookingIds = bookings.map((b) => b.id);
      let payments: FilteredPayment[] = [];
      if (bookingIds.length) {
        const { data: payData, error: payError } = await supabase
          .from("payments")
          .select("id, booking_id, amount, payment_type, payment_status, transaction_date, created_at")
          .in("booking_id", bookingIds)
          .gte("transaction_date", startIso)
          .lte("transaction_date", endIso);
        if (cancelled) return;
        if (payError) {
          setState((s) => ({ ...s, loading: false, error: describeError(payError, LOAD_FALLBACK) }));
          return;
        }
        payments = operatorPayments((payData || []) as unknown as FilteredPayment[]);
      }

      // Filter expenses by location/vehicle (no source filter for expenses)
      let expenses = (expRes.data || []) as unknown as FilteredExpense[];
      expenses = expenses.filter((e) => {
        if (f.vehicleIds.length && (!e.vehicle_id || !f.vehicleIds.includes(e.vehicle_id))) return false;
        if (f.locationIds.length) {
          const loc = e.location_id || (e.vehicle_id ? vehicleLocationMap[e.vehicle_id] : null);
          if (!loc || !f.locationIds.includes(loc)) return false;
        }
        return true;
      });

      // In-window payouts and all-team pending obligations stay two separate lists: a pending payout
      // from an earlier period is owed, but it is not a cost of the period being viewed.
      const payoutInScope = (p: FilteredPayout) => {
        if (f.vehicleIds.length && (!p.vehicle_id || !f.vehicleIds.includes(p.vehicle_id))) return false;
        if (f.locationIds.length) {
          const loc = p.vehicle_id ? vehicleLocationMap[p.vehicle_id] : null;
          if (!loc || !f.locationIds.includes(loc)) return false;
        }
        return true;
      };
      const payouts = ((payoutRes.data || []) as FilteredPayout[]).filter(payoutInScope);
      const pendingPayouts = ((pendingPayoutRes.data || []) as FilteredPayout[]).filter(payoutInScope);

      setState({ loading: false, error: null, bookings, payments, expenses, payouts, pendingPayouts, vehicleLocationMap });
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    enabled,
    attempt,
    currentTeam?.id,
    f.start.getTime(),
    f.end.getTime(),
    f.locationIds.join(","),
    f.vehicleIds.join(","),
    f.sources.join(","),
  ]);

  return { ...state, reload };
}

const MarginDataCtx = createContext<State | null>(null);

/**
 * Runs Margin's reads once for the whole page (round 3: each of about nine components called the hook and
 * ran the same five or six queries on every filter change, settling at different moments). Put it inside
 * MarginFiltersProvider.
 */
export function MarginDataProvider({ children }: { children: ReactNode }) {
  const value = useMarginDataFetch(true);
  return createElement(MarginDataCtx.Provider, { value }, children);
}

/** Margin's figures for the current filters: from MarginDataProvider, or fetched here when there is none. */
export function useMarginData(): State {
  const shared = useContext(MarginDataCtx);
  const own = useMarginDataFetch(shared === null);
  return shared ?? own;
}
