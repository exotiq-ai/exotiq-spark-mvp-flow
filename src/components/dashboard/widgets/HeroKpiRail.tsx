import { useMemo } from "react";
import { cn, formatCurrency } from "@/lib/utils";
import { KpiMoney } from "@/components/common/KpiRail";
import { joinPresent } from "@/components/common/InlineList";
import { useCountUp } from "@/hooks/useCountUp";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import {
  fleetStatusCounts,
  pickupsOnDay,
  returnsOnDay,
  sumCollectedOnDay,
} from "@/lib/fleetMetrics";
import { DeltaChip } from "./DeltaChip";

/**
 * HeroKpiRail — the 4-cell KPI rail for the Daily Brief hero.
 *
 * Same look as the shared <KpiRail> (src/components/common/KpiRail.tsx): tabular figures,
 * sentence-case 12 px labels, hairline dividers. It is its own component only because it also
 * counts up, shows a change chip beside each figure and a faint sparkline behind "Collected".
 *
 * Every filter/status decision routes through src/lib/fleetMetrics so today's
 * and yesterday's numbers use identical definitions. "Collected" reads from
 * payments (cash actually received), never booking total_value.
 */

interface HeroKpiRailProps {
  /** Cars off the lot now: on rent plus late returns (`fleetStatusCounts().out`, the same as Pulse). */
  out: number;
  pickupsToday: number;
  returnsToday: number;
  /** Cash collected today. Passed in from useDailyBrief so the whole dashboard agrees. */
  collectedToday: number;
  utilization: number;
}

const identity = (n: number) => n.toLocaleString();

interface RailCell {
  key: string;
  label: string;
  value: number;
  delta: number;
  format: (n: number) => string;
  /** A money figure: drawn with the shared KpiMoney (the team's currency, whole unless the cell is too narrow). */
  money?: boolean;
  /** 7-day collections, drawn faintly behind the "Collected" cell. */
  spark?: number[];
  /** Small second line under the label. */
  subline?: string;
}

export const HeroKpiRail = ({
  out,
  pickupsToday,
  returnsToday,
  collectedToday,
  utilization,
}: HeroKpiRailProps) => {
  const { bookings, payments, vehicles } = useLocationFilteredFleet();

  // Yesterday's same-day metrics + 7-day utilization avg using the exact same helpers.
  const { yOut, yPickups, yReturns, yCollected, collectedSeries, utilization7dAvg } = useMemo(() => {
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayDay = new Date(yesterday);
    yesterdayDay.setHours(12, 0, 0, 0);

    const yOut = fleetStatusCounts(vehicles || [], bookings || [], yesterday).out;
    const yPickups = pickupsOnDay(bookings || [], yesterdayDay).length;
    const yReturns = returnsOnDay(bookings || [], yesterdayDay).length;
    const yCollected = sumCollectedOnDay(payments || [], yesterday);

    // 7-day collections sparkline
    const days: number[] = [];
    for (let i = 6; i >= 0; i--) {
      const day = new Date(now);
      day.setDate(day.getDate() - i);
      days.push(sumCollectedOnDay(payments || [], day));
    }

    // 7-day rolling utilization avg: cars out ÷ operational fleet at midday, per day (same rule as today's).
    let utilization7dAvg = 0;
    let sum = 0;
    let fleetSize = 0;
    for (let i = 0; i < 7; i++) {
      const day = new Date(now);
      day.setDate(day.getDate() - i);
      day.setHours(12, 0, 0, 0);
      const counts = fleetStatusCounts(vehicles || [], bookings || [], day);
      fleetSize = counts.total;
      if (counts.total > 0) sum += counts.out / counts.total;
    }
    if (fleetSize > 0) utilization7dAvg = Math.round((sum / 7) * 100);

    return { yOut, yPickups, yReturns, yCollected, collectedSeries: days, utilization7dAvg };
  }, [bookings, payments, vehicles]);

  const cells: RailCell[] = [
    { key: "out", label: "Out", value: out, delta: out - yOut, format: identity },
    { key: "pickups", label: "Pickups", value: pickupsToday, delta: pickupsToday - yPickups, format: identity },
    { key: "returns", label: "Returns", value: returnsToday, delta: returnsToday - yReturns, format: identity },
    collectedToday > 0 || yCollected > 0
      ? {
          key: "collected",
          label: "Collected",
          value: collectedToday,
          delta: collectedToday - yCollected,
          format: (n: number) => formatCurrency(n),
          money: true,
          spark: collectedSeries,
        }
      : {
          key: "utilization",
          label: "Utilization",
          value: utilization,
          delta: 0,
          format: (n: number) => `${n}%`,
          subline: `7-day avg ${utilization7dAvg}%`,
        },
  ];

  // When the fourth cell is already Utilization, a line below repeating it adds nothing; it is
  // only printed when that cell shows Collected instead.
  const fourthIsUtilization = cells[3].key === "utilization";

  return (
    <div className="space-y-2">
    <dl
      className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4 sm:gap-x-0 sm:divide-x sm:divide-border/60"
      aria-label="Today's fleet KPIs"
    >
      {cells.map((cell, i) => (
        <KpiCell
          key={cell.key}
          label={cell.label}
          value={cell.value}
          delta={cell.delta}
          format={cell.format}
          money={cell.money}
          subline={cell.subline}
          spark={cell.spark}
          className={cn(
            "relative px-0 sm:px-5 first:sm:pl-0 last:sm:pr-0 py-2 sm:py-0",
            "min-w-0",
            // Phone (two columns): one rule across the top of the second row. `divide-y` drew it
            // above three of the four cells, so the first row was half-ruled.
            i >= 2 && "border-t border-border/60 sm:border-t-0",
          )}
        />
      ))}
    </dl>
      {!fourthIsUtilization && (
        <p className="text-xs text-muted-foreground tabular-nums">
          {joinPresent([`Utilization today ${utilization}%`, `7-day avg ${utilization7dAvg}%`])}
        </p>
      )}
    </div>
  );
};

interface KpiCellProps {
  label: string;
  value: number;
  delta: number;
  format: (n: number) => string;
  money?: boolean;
  subline?: string;
  spark?: number[];
  className?: string;
}

/**
 * One group of the description list: `div > dt, dd, dd`. The label comes first in the DOM (so it is
 * read before its figure); CSS `order` draws the figure on top, as in the shared KpiRail.
 */
const KpiCell = ({ label, value, delta, format, money, subline, spark, className }: KpiCellProps) => {
  const { value: animated } = useCountUp({
    end: value,
    duration: 700,
    delay: 80,
    decimals: 0,
  });
  const animatedNum = Number(animated.replace(/,/g, ""));
  const shown = Number.isFinite(animatedNum) ? animatedNum : value;

  return (
    // data-kpi-cell: the room KpiMoney measures before it shortens a figure.
    <div className={cn("flex flex-col", className)} data-kpi-cell="">
      <dt className="order-2 mt-1.5 text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="order-1 m-0 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {/* Positioned against the cell (which is `relative`), faintly behind the figure. */}
        {spark && (
          <MiniSparkline values={spark} className="pointer-events-none absolute inset-x-0 bottom-1 h-6 opacity-[0.18]" />
        )}
        {/* Steps up at lg, not sm: four columns beside the sidebar on a tablet are about 120 px each. */}
        <span className="relative text-[1.75rem] lg:text-[2.125rem] leading-none font-semibold tracking-tight tabular-nums text-foreground">
          {money ? <KpiMoney amount={shown} /> : format(shown)}
        </span>
        {delta !== 0 && <DeltaChip delta={delta} format={money ? format : undefined} title="vs yesterday" />}
      </dd>
      {subline && (
        <dd className="order-3 m-0 mt-1 text-xs text-muted-foreground tabular-nums">{subline}</dd>
      )}
    </div>
  );
};

const MiniSparkline = ({ values, className }: { values: number[]; className?: string }) => {
  if (values.length === 0) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const w = 100;
  const h = 24;
  const step = w / Math.max(values.length - 1, 1);
  const points = values
    .map((v, i) => `${(i * step).toFixed(1)},${(h - ((v - min) / range) * h).toFixed(1)}`)
    .join(" ");
  const areaPoints = `0,${h} ${points} ${w},${h}`;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className={className}
      aria-hidden
    >
      <defs>
        <linearGradient id="spark-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0.6" />
          <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={areaPoints} fill="url(#spark-grad)" />
      <polyline
        points={points}
        fill="none"
        stroke="hsl(var(--primary))"
        strokeWidth={1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export default HeroKpiRail;
