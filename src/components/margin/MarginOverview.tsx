import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatCurrency, formatPercent } from "@/lib/marginCsv";
import { TrendingUp, TrendingDown, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MarginHealthTone, MarginSummary } from "@/lib/marginSummary";

export interface MarginSummaryProps {
  loading: boolean;
  /** Computed once by MarginPeriodSummary (src/lib/marginSummary.ts), so every width shows the same figures. */
  summary: MarginSummary;
}

/** Text colour for the margin figure: a state colour only when the state is the message. */
const HEALTH_TEXT: Record<MarginHealthTone, string> = {
  success: "text-success-text",
  neutral: "text-foreground",
  warning: "text-warning-text",
  destructive: "text-destructive-text",
};

const LABEL = "text-xs font-medium text-muted-foreground";

/**
 * The Margin summary, one layout for every width:
 *   [ Operator net (the answer) ] [ Margin ] [ Gross booked ]
 * then one strip of the six figures the net is made of. On a phone the first block takes the full width,
 * Margin and Gross booked sit two-up under it, and the strip runs two per row.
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
        <div className="grid grid-cols-2 md:grid-cols-[1.6fr,1fr,1fr] gap-3">
          {/* Operator net: the one tile with a Gulf Blue edge, because it is the answer the page exists for. */}
          <Card variant="flat" className="col-span-2 border-primary/40 md:col-span-1">
            <CardContent className="p-4 md:p-5 space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className={cn(LABEL, "flex items-center gap-1")}>
                  Operator net
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label="How Operator Net is calculated"
                        className="-m-2 rounded-md p-2 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Info className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="max-w-[260px] text-xs">
                      Gross Booked − Platform Fees − Vehicle Expenses − Partner Payouts created in this period. Pending payouts from other periods are listed separately.
                    </TooltipContent>
                  </Tooltip>
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full",
                    !positive
                      ? "bg-destructive/10 text-destructive-text"
                      : health.tone === "success"
                        ? "bg-success/10 text-success-text"
                        : "bg-muted text-muted-foreground",
                  )}
                >
                  {!positive ? (
                    <TrendingDown className="h-3 w-3" aria-hidden="true" />
                  ) : marginPct != null ? (
                    <TrendingUp className="h-3 w-3" aria-hidden="true" />
                  ) : null}
                  {/* A loss says "Loss"; an empty period says "No activity". Never a green 0.0%. */}
                  {health.label}
                </span>
              </div>
              <div className={cn("text-3xl md:text-[32px] font-semibold tabular-nums leading-none break-words", !positive && "text-destructive-text")}>
                {loading ? "…" : formatCurrency(operatorNet)}
              </div>
              <div className="text-xs text-muted-foreground tabular-nums">
                from {formatCurrency(gross)} gross · {bookingCount} {bookingCount === 1 ? "booking" : "bookings"}
              </div>
            </CardContent>
          </Card>

          {/* Margin % */}
          <Card variant="flat">
            <CardContent className="p-4 md:p-5 space-y-2 min-w-0">
              <span className={cn(LABEL, "flex items-center gap-1")}>
                Margin
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label="How Margin is calculated"
                      className="-m-2 rounded-md p-2 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Info className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="max-w-[220px] text-xs">
                    Operator Net ÷ Gross Booked.
                  </TooltipContent>
                </Tooltip>
              </span>
              <div className={cn("text-xl md:text-3xl font-semibold tabular-nums leading-none", HEALTH_TEXT[health.tone])}>
                {loading ? "…" : marginPct == null ? "—" : formatPercent(marginPct)}
              </div>
              <div className="text-xs text-muted-foreground">
                {marginPct == null ? "Nothing booked in this period" : `${health.label} margin`}
              </div>
            </CardContent>
          </Card>

          {/* Gross booked */}
          <Card variant="flat">
            <CardContent className="p-4 md:p-5 space-y-2 min-w-0">
              <span className={LABEL}>Gross booked</span>
              <div className="text-xl md:text-3xl font-semibold tabular-nums leading-none break-words">
                {loading ? "…" : formatCurrency(gross)}
              </div>
              <div className="text-xs text-muted-foreground tabular-nums">
                {bookingCount} {bookingCount === 1 ? "booking" : "bookings"} in period
              </div>
            </CardContent>
          </Card>
        </div>

        {/* What the net is made of: one strip on hairlines. Six columns only from lg: at tablet width they
            cut the money off ("$26,072.…"). */}
        <dl
          aria-label="What the net is made of"
          className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-x-4 gap-y-3 border-y border-border/60 py-3"
        >
          {secondary.map((s) => (
            <div key={s.label} className="min-w-0">
              <dt className={LABEL}>{s.label}</dt>
              <dd className="m-0 text-sm font-semibold tabular-nums break-words">
                {loading ? "…" : s.value}
              </dd>
              {s.sub && (
                <dd className="m-0 text-xs text-muted-foreground tabular-nums">
                  {s.sub}
                </dd>
              )}
            </div>
          ))}
        </dl>
      </div>
    </TooltipProvider>
  );
}
