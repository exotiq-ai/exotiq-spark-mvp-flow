import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { Card, CardContent } from "@/components/ui/card";
import { AlertTriangle, ChevronRight, Clock, ReceiptText, RefreshCw, Users, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { describeError } from "@/lib/describeError";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/marginCsv";
import { useMarginData, sumPendingPayouts } from "./useMarginData";
import { staleDepositBookingIds, staleDepositCutoff, STALE_DEPOSIT_DAYS } from "@/lib/marginSummary";

interface Props {
  onNavigate: (tab: "review" | "payouts" | "deposits") => void;
  /** The open tab: an item that only links to the tab already open is not drawn (it repeated its total). */
  activeTab?: string;
}

/**
 * Surfaces "what needs your attention" for the margin module.
 * Rendered above the KPI hero — the reason a user opens Margin belongs at the top.
 * Hidden entirely when there is nothing to do (no false urgency).
 */
export function MarginActionStrip({ onNavigate, activeTab }: Props) {
  const { currentTeam } = useTeam();
  // All pending and scheduled payouts of the team, whatever the period and the filters: this strip is about what
  // is owed now, so it always equals the Partners table (round 9, fable-B R9-4).
  const { pendingPayouts } = useMarginData();
  const [reviewCount, setReviewCount] = useState(0);
  const [staleDeposits, setStaleDeposits] = useState(0);
  // A count that could not be read is not zero: the strip says what it could not check, with a retry
  // (round 4, R4-1), instead of silently dropping "N expenses awaiting review".
  const [checkError, setCheckError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!currentTeam?.id) {
      setReviewCount(0);
      setStaleDeposits(0);
      setCheckError(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const [reviewRes, depRes] = await Promise.all([
        supabase
          .from("vehicle_expenses")
          .select("id", { count: "exact", head: true })
          .eq("team_id", currentTeam.id)
          .eq("status", "pending_review"),
        supabase
          .from("payments")
          .select("booking_id")
          .eq("team_id", currentTeam.id)
          .eq("payment_type", "deposit")
          .eq("payment_status", "held")
          .lte("transaction_date", staleDepositCutoff()),
      ]);
      if (cancelled) return;
      const failure = reviewRes.error ?? depRes.error;
      setCheckError(failure ? describeError(failure, "The checks could not run.") : null);
      setReviewCount(reviewRes.error ? 0 : reviewRes.count || 0);
      // One deposit per booking: the Deposits tab lists the same bookings under "Held over 7 days".
      setStaleDeposits(depRes.error ? 0 : staleDepositBookingIds((depRes.data ?? []) as { booking_id: string | null }[]).length);
    })();
    return () => { cancelled = true; };
  }, [currentTeam?.id, attempt]);

  const pendingPayoutTotal = sumPendingPayouts(pendingPayouts);
  const pendingPayoutCount = pendingPayouts.filter(
    (p) => p.status === "pending" || p.status === "scheduled",
  ).length;

  const items: {
    key: string;
    icon: LucideIcon;
    label: string;
    detail: string;
    tone: "warn" | "info";
    tab: "review" | "payouts" | "deposits";
  }[] = [];

  if (reviewCount > 0) {
    items.push({
      key: "review",
      icon: ReceiptText,
      label: `${reviewCount} ${reviewCount === 1 ? "expense" : "expenses"} awaiting review`,
      detail: "Match to vehicle or booking",
      tone: "warn",
      tab: "review",
    });
  }
  if (pendingPayoutTotal > 0) {
    items.push({
      key: "payouts",
      icon: Users,
      label: `${formatCurrency(pendingPayoutTotal)} in partner payouts`,
      detail: `${pendingPayoutCount} pending, all periods`,
      tone: "info",
      tab: "payouts",
    });
  }
  if (staleDeposits > 0) {
    items.push({
      key: "deposits",
      icon: Clock,
      label: `${staleDeposits} ${staleDeposits === 1 ? "deposit" : "deposits"} held over ${STALE_DEPOSIT_DAYS} days`,
      // All periods, as the payouts item says: the Deposits tab lists them above the period's ledger.
      detail: "Release or apply, all periods",
      tone: "warn",
      tab: "deposits",
    });
  }

  const shown = items.filter((it) => it.tab !== activeTab);
  if (shown.length === 0 && !checkError) return null;

  return (
    <Card variant="flat" className="border-warning/40">
      <CardContent className="p-3 md:p-4">
        <h2 className="flex items-center gap-2 mb-2 text-sm font-semibold">
          <AlertTriangle className="h-4 w-4 text-warning-text" aria-hidden="true" />
          Needs your attention
        </h2>
        {/* auto-fit: one item takes the whole row instead of a third of it with its amount cut off */}
        <div className="grid grid-cols-1 gap-2 md:grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">
          {shown.map((it) => (
            <button
              key={it.key}
              type="button"
              onClick={() => onNavigate(it.tab)}
              className={cn(
                "group flex min-h-11 items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              )}
            >
              <it.icon
                className={cn("h-4 w-4 shrink-0", it.tone === "warn" ? "text-warning-text" : "text-muted-foreground")}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium tabular-nums break-words">{it.label}</div>
                <div className="text-xs text-muted-foreground">{it.detail}</div>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
        {checkError && (
          <div role="alert" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-2 text-sm">
            <p className="min-w-0 flex-1">
              <span className="font-medium">Expenses awaiting review and held deposits could not be checked.</span>{" "}
              <span className="text-muted-foreground">{checkError}</span>
            </p>
            <Button variant="outline" className="min-h-10 shrink-0 lg:min-h-9" onClick={() => setAttempt((n) => n + 1)}>
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              Try again
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
