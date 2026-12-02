import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { Card, CardContent } from "@/components/ui/card";
import { AlertTriangle, ChevronRight, Clock, ReceiptText, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/marginCsv";
import { useMarginData, sumPendingPayouts } from "./useMarginData";

interface Props {
  onNavigate: (tab: "review" | "payouts" | "deposits") => void;
}

/**
 * Surfaces "what needs your attention" for the margin module.
 * Rendered above the KPI hero — the reason a user opens Margin belongs at the top.
 * Hidden entirely when there is nothing to do (no false urgency).
 */
export function MarginActionStrip({ onNavigate }: Props) {
  const { currentTeam } = useTeam();
  // All pending and scheduled payouts, whatever the period: this strip is about what is owed now.
  const { pendingPayouts } = useMarginData();
  const [reviewCount, setReviewCount] = useState(0);
  const [staleDeposits, setStaleDeposits] = useState(0);

  useEffect(() => {
    if (!currentTeam?.id) {
      setReviewCount(0);
      setStaleDeposits(0);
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
          .select("id, transaction_date, payment_status, payment_type", { count: "exact", head: false })
          .eq("team_id", currentTeam.id)
          .eq("payment_type", "deposit")
          .eq("payment_status", "held")
          .lte("transaction_date", new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()),
      ]);
      if (cancelled) return;
      setReviewCount(reviewRes.count || 0);
      setStaleDeposits(depRes.count || 0);
    })();
    return () => { cancelled = true; };
  }, [currentTeam?.id]);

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
      label: `${staleDeposits} ${staleDeposits === 1 ? "deposit" : "deposits"} held over 7 days`,
      detail: "Release or apply",
      tone: "warn",
      tab: "deposits",
    });
  }

  if (items.length === 0) return null;

  return (
    <Card className="border-warning/30 bg-warning/[0.03]">
      <CardContent className="p-3 md:p-4">
        <h2 className="flex items-center gap-2 mb-2 text-sm font-medium text-warning-tinted">
          <AlertTriangle className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
          Needs your attention
        </h2>
        {/* auto-fit: one item takes the whole row instead of a third of it with its amount cut off */}
        <div className="grid grid-cols-1 gap-2 md:grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">
          {items.map((it) => (
            <button
              key={it.key}
              type="button"
              onClick={() => onNavigate(it.tab)}
              className={cn(
                "group flex min-h-11 items-center gap-3 rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-left transition hover:border-primary/40 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              )}
            >
              <span
                className={cn(
                  "shrink-0 grid place-items-center h-8 w-8 rounded-md",
                  it.tone === "warn"
                    ? "bg-warning/10 text-warning-tinted"
                    : "bg-primary/10 text-primary",
                )}
              >
                <it.icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium tabular-nums break-words">{it.label}</div>
                <div className="text-xs text-muted-foreground">{it.detail}</div>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 transition group-hover:translate-x-0.5 group-hover:text-foreground" aria-hidden="true" />
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
