import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { KpiRail, type KpiRailItem, type KpiTone } from "@/components/common/KpiRail";
import { formatCurrency, formatPercent } from "@/lib/marginCsv";
import { TrendingUp, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MarginHealthTone, MarginSummary } from "@/lib/marginSummary";
import { InfoPopover } from "./InfoPopover";
import { InlineList } from "@/components/common/InlineList";

export interface MarginSummaryProps {
  loading: boolean;
  /** Computed once by MarginPeriodSummary (src/lib/marginSummary.ts), so every width shows the same figures. */
  summary: MarginSummary;
  /**
   * Nothing happened in the period (no bookings that count, payments or expenses). The six-figure rail would
   * be six "$0.00": it becomes one line instead.
   */
  empty?: boolean;
}

/** The margin figure takes a state colour only when the state is the message. */
const HEALTH_TONE: Record<MarginHealthTone, KpiTone> = {
  success: "success",
  neutral: "default",
  warning: "warning",
  destructive: "danger",
};

/**
 * The Margin summary, one layout for every width and no boxes:
 *   Operator net (the answer, the one larger figure)   |  Margin  |  Gross booked
 * then one rail of the six figures the net is made of. Operator net is emphasised by size and position
 * only; a tinted border made it look like a selected control. Everything else is the shared `KpiRail`,
 * the same summary row as every other module. Below `lg` Operator net takes the full width, so its label
 * and the health pill never wrap inside a narrow column.
 */
export function MarginOverview({ loading, summary, empty = false }: MarginSummaryProps) {
  // Below lg the six figures sit behind one disclosure, so a phone reaches the tabs in the first screen
  // (round 3: eight figures stood between the header and the tab bar). From lg they are always shown.
  const [partsOpen, setPartsOpen] = useState(false);
  const partsId = useId();
  const {
    gross,
    collected,
    refunds,
    outstanding,
    fees,
    vehicleExpenses,
    periodPayouts,
    operatorNet,
    marginPct,
    bookingCount,
    health,
  } = summary;
  const positive = health.positive;
  const bookingsLabel = `${bookingCount} ${bookingCount === 1 ? "booking" : "bookings"}`;

  const headline: KpiRailItem[] = [
    {
      key: "margin",
      label: "Margin",
      value: loading ? "…" : marginPct == null ? "—" : formatPercent(marginPct),
      tone: HEALTH_TONE[health.tone],
      // With no bookings the hint is the formula itself (the empty period is already said by "No activity"
      // and the tab below). Otherwise the health word, with the info button inline after its last word, so
      // a wrapped hint keeps the icon beside its text instead of pushing it to the cell's far edge.
      hint:
        marginPct == null ? (
          "Operator net ÷ gross booked"
        ) : (
          <span>
            {`${health.label} margin`}
            {"\u00a0"}
            <InfoPopover label="How Margin is calculated">Operator net ÷ gross booked.</InfoPopover>
          </span>
        ),
    },
    {
      key: "gross",
      label: "Gross booked",
      value: loading ? "…" : formatCurrency(gross),
      hint: `${bookingsLabel} in period`,
    },
  ];

  // The components of the net are secondary to the three figures above, so they are set smaller.
  const part = (value: string) => <span className="text-lg lg:text-xl">{loading ? "…" : value}</span>;
  const parts: KpiRailItem[] = [
    { key: "collected", label: "Collected", value: part(formatCurrency(collected)) },
    { key: "outstanding", label: "Outstanding", value: part(formatCurrency(outstanding)) },
    { key: "fees", label: "Platform fees", value: part(formatCurrency(fees)) },
    { key: "vehicle-expenses", label: "Vehicle expenses", value: part(formatCurrency(vehicleExpenses)) },
    // Pending payouts from every period are owed but not a cost of this period; the attention strip above
    // and the Payouts tab state that total, so it is not printed a third time here.
    { key: "partner-payouts", label: "Partner payouts", value: part(formatCurrency(periodPayouts)) },
    { key: "refunds", label: "Refunds", value: part(formatCurrency(refunds)) },
  ];

  // An empty period is one plain line, not a 40 px "$0.00" hero with a "No activity" pill over smaller
  // dashes (round 5, opus-B). The open tab below says what to do about it.
  if (!loading && empty) {
    return (
      <div className="border-b border-border/60 pb-4" data-testid="margin-empty-period">
        <InlineList
          className="text-sm text-muted-foreground"
          items={[
            <span>
              Operator net <span className="font-medium text-foreground tabular-nums">{formatCurrency(operatorNet)}</span>
            </span>,
            health.label,
          ]}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* items-baseline: the three figures sit on one line whatever their size. */}
      <div className="grid gap-x-10 gap-y-5 border-b border-border/60 pb-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-baseline">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
            <span
              className={cn(
                "text-3xl font-semibold leading-none tracking-tight tabular-nums [overflow-wrap:anywhere] lg:text-[2.5rem]",
                !positive && "text-destructive-text",
              )}
            >
              {loading ? "…" : formatCurrency(operatorNet)}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 self-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold",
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
          <div className="mt-1.5 flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <span className="whitespace-nowrap">Operator net</span>
            <InfoPopover label="How Operator net is calculated">
              Gross booked − platform fees − vehicle expenses − partner payouts created in this period. Pending
              payouts from other periods are listed separately.
            </InfoPopover>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            from {formatCurrency(gross)} gross · {bookingsLabel}
          </p>
        </div>

        <KpiRail label="Margin and gross booked" items={headline} />
      </div>

      {/* What the net is made of: the shared rail. Six columns only from lg; three per row on a tablet. */}
      <div className="border-b border-border/60 pb-4">
          <button
            type="button"
            aria-expanded={partsOpen}
            aria-controls={partsId}
            onClick={() => setPartsOpen((open) => !open)}
            className="flex min-h-10 items-center gap-1 rounded-md text-sm font-medium text-primary-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
          >
            {partsOpen ? "Hide what the net is made of" : "What the net is made of"}
            <ChevronDown className={cn("h-4 w-4 transition-transform", partsOpen && "rotate-180")} aria-hidden="true" />
          </button>
          <div id={partsId} className={cn(partsOpen ? "mt-3 block" : "hidden", "lg:mt-0 lg:block")}>
            <KpiRail label="What the net is made of" items={parts} />
          </div>
      </div>
    </div>
  );
}
