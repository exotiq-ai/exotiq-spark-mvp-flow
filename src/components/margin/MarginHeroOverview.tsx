import { useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { formatCurrency, formatPercent } from "@/lib/marginCsv";
import { TrendingUp, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MarginSummaryProps } from "./MarginOverview";

export function MarginHeroOverview({ loading, summary }: MarginSummaryProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  // Same figures and the same health rule as the desktop tiles (src/lib/marginSummary.ts).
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

  const slides: {
    key: string;
    title: string;
    primary: { label: string; value: number };
    secondary: { label: string; value: number; isCount?: boolean }[];
  }[] = [
    {
      key: "revenue",
      title: "Revenue",
      primary: { label: "Gross Booked", value: gross },
      secondary: [
        { label: "Collected", value: collected },
        { label: "Outstanding", value: outstanding },
      ],
    },
    {
      key: "costs",
      title: "Costs",
      primary: { label: "Vehicle Expenses", value: vehicleExpenses },
      secondary: [
        { label: "Platform Fees", value: fees },
        { label: "Refunds", value: refunds },
      ],
    },
    {
      key: "partners",
      title: "Partners",
      primary: { label: "Partner Payouts", value: periodPayouts },
      secondary: [
        { label: "Pending, all periods", value: pendingPayoutsAllTime },
        { label: "Bookings", value: bookingCount, isCount: true },
      ],
    },
  ];

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    if (idx !== active) setActive(idx);
  };

  return (
    <div className="space-y-3">
      {/* Hero */}
      <Card className="border-primary/30 overflow-hidden">
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground uppercase tracking-wider font-medium">
              Operator Net
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full",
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
              {/* A loss says "Loss"; a percentage is shown only when something was booked. */}
              {!positive || marginPct == null ? health.label : formatPercent(marginPct)}
            </span>
          </div>
          <div className={cn("text-3xl font-semibold tabular-nums break-words", !positive && "text-destructive")}>
            {loading ? "…" : formatCurrency(operatorNet)}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            from {formatCurrency(gross)} gross · {bookingCount} {bookingCount === 1 ? "booking" : "bookings"}
          </div>
        </CardContent>
      </Card>

      {/* Swipeable secondary cards */}
      <div>
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="flex overflow-x-auto snap-x snap-mandatory gap-3 -mx-4 px-4 pb-2 scrollbar-none"
          style={{ scrollbarWidth: "none" }}
        >
          {slides.map((s) => (
            <Card key={s.key} className="snap-center shrink-0 w-[calc(100%-2rem)]">
              <CardContent className="p-4 space-y-2">
                <div className="text-xs text-muted-foreground uppercase tracking-wider font-medium">
                  {s.title}
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm text-muted-foreground truncate">{s.primary.label}</span>
                  <span className="text-lg font-semibold tabular-nums">
                    {formatCurrency(s.primary.value)}
                  </span>
                </div>
                <div className="pt-2 border-t border-border/50 grid grid-cols-2 gap-2">
                  {s.secondary.map((row) => (
                    <div key={row.label} className="min-w-0">
                      <div className="text-[11px] text-muted-foreground uppercase">{row.label}</div>
                      <div className="text-sm font-medium tabular-nums break-words">
                        {row.isCount ? row.value : formatCurrency(row.value)}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="flex justify-center gap-1.5 mt-2">
          {slides.map((sl, i) => (
            <span
              key={sl.key}
              aria-hidden="true"
              className={cn(
                "h-1.5 rounded-full transition-all",
                i === active ? "w-6 bg-primary" : "w-1.5 bg-muted-foreground/30",
              )}
            />
          ))}
        </div>
      </div>

    </div>
  );
}
