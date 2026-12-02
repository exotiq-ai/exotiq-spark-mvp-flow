import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatCurrency, formatPercent } from "@/lib/marginCsv";
import { TrendingUp, TrendingDown, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { MARGIN_TONE_TEXT, type MarginSummary } from "@/lib/marginSummary";

export interface MarginSummaryProps {
  loading: boolean;
  /** Computed once by MarginPeriodSummary (src/lib/marginSummary.ts) and shared with the phone hero. */
  summary: MarginSummary;
}

/**
 * Desktop margin hero — 3-zone rail matching Dashboard/Pulse cohesion:
 *   [ Operator Net (hero) ] [ Margin % ] [ Gross Booked ]
 * followed by a single dense secondary strip for supporting metrics.
 */
export function MarginOverview({ loading, summary }: MarginSummaryProps) {
  const {
    gross,
    collected,
    refunds,
    outstanding,
    fees,
    vehicleExpenses,
    periodPayouts,
    pendingPayoutsAllTime,
    operatorNet,
    marginPct,
    bookingCount,
    health,
  } = summary;
  const positive = health.positive;
  const marginHealthTone = MARGIN_TONE_TEXT[health.tone];

  const secondary = [
    { label: "Collected", value: formatCurrency(collected) },
    { label: "Outstanding", value: formatCurrency(outstanding) },
    { label: "Platform fees", value: formatCurrency(fees) },
    { label: "Vehicle expenses", value: formatCurrency(vehicleExpenses) },
    {
      label: "Partner payouts",
      value: formatCurrency(periodPayouts),
      // Pending payouts from every period: owed, but not a cost of the period shown.
      sub: pendingPayoutsAllTime > 0 ? `${formatCurrency(pendingPayoutsAllTime)} pending, all periods` : undefined,
    },
    { label: "Refunds", value: formatCurrency(refunds) },
  ];

  return (
    <TooltipProvider delayDuration={150}>
      <div className="space-y-3">
        {/* Hero rail */}
        <div className="grid grid-cols-1 md:grid-cols-[1.6fr,1fr,1fr] gap-3">
          {/* Operator Net — hero tile */}
          <Card className="border-primary/30 bg-gradient-to-br from-primary/[0.04] to-transparent">
            <CardContent className="p-5 space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] uppercase tracking-wider font-medium text-muted-foreground flex items-center gap-1">
                  Operator Net
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label="How Operator Net is calculated"
                        className="text-muted-foreground/60 hover:text-foreground"
                      >
                        <Info className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="max-w-[260px] text-xs">
                      Gross Booked − Platform Fees − Vehicle Expenses − Partner Payouts created in this period. Pending payouts from other periods are listed separately.
                    </TooltipContent>
                  </Tooltip>
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full",
                    !positive
                      ? "bg-destructive/10 text-destructive"
                      : health.tone === "success"
                        ? "bg-success/10 text-success"
                        : "bg-muted text-muted-foreground",
                  )}
                >
                  {!positive ? (
                    <TrendingDown className="h-3 w-3" aria-hidden="true" />
                  ) : marginPct != null ? (
                    <TrendingUp className="h-3 w-3" aria-hidden="true" />
                  ) : null}
                  {health.label}
                </span>
              </div>
              <div className={cn("text-3xl md:text-[32px] font-semibold tabular-nums leading-none break-words", !positive && "text-destructive")}>
                {loading ? "…" : formatCurrency(operatorNet)}
              </div>
              <div className="text-xs text-muted-foreground tabular-nums">
                from {formatCurrency(gross)} gross · {bookingCount} {bookingCount === 1 ? "booking" : "bookings"}
              </div>
            </CardContent>
          </Card>

          {/* Margin % */}
          <Card>
            <CardContent className="p-5 space-y-2 min-w-0">
              <span className="text-[11px] uppercase tracking-wider font-medium text-muted-foreground flex items-center gap-1">
                Margin
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label="How Margin is calculated"
                      className="text-muted-foreground/60 hover:text-foreground"
                    >
                      <Info className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="max-w-[220px] text-xs">
                    Operator Net ÷ Gross Booked.
                  </TooltipContent>
                </Tooltip>
              </span>
              <div className={cn("text-3xl font-semibold tabular-nums leading-none", marginHealthTone)}>
                {loading ? "…" : marginPct == null ? "—" : formatPercent(marginPct)}
              </div>
              <div className="text-xs text-muted-foreground">
                {marginPct == null ? "Nothing booked in this period" : `${health.label} margin`}
              </div>
            </CardContent>
          </Card>

          {/* Gross Booked */}
          <Card>
            <CardContent className="p-5 space-y-2 min-w-0">
              <span className="text-[11px] uppercase tracking-wider font-medium text-muted-foreground">
                Gross Booked
              </span>
              <div className="text-3xl font-semibold tabular-nums leading-none break-words">
                {loading ? "…" : formatCurrency(gross)}
              </div>
              <div className="text-xs text-muted-foreground">
                {bookingCount} {bookingCount === 1 ? "booking" : "bookings"} in period
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Secondary strip — one dense row */}
        <Card className="bg-muted/30">
          <CardContent className="p-3">
            {/* Six columns only from lg: at tablet width they cut the money off ("$26,072.…"). */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-x-4 gap-y-3">
              {secondary.map((s) => (
                <div key={s.label} className="min-w-0">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {s.label}
                  </div>
                  <div className="text-sm font-semibold tabular-nums break-words">
                    {loading ? "…" : s.value}
                  </div>
                  {s.sub && (
                    <div className="text-xs text-warning-tinted tabular-nums">
                      {s.sub}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </TooltipProvider>
  );
}
