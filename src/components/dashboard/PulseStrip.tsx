import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { fleetStatusCounts } from "@/lib/fleetMetrics";
import { useChartData } from "@/hooks/useChartData";
import { useMoney } from "@/hooks/useMoney";
import { RevenueLineChart } from "@/components/charts/RevenueLineChart";
import { ArrowUpRight, ArrowDownLeft, TrendingUp, TrendingDown } from "lucide-react";
import { format, isToday } from "date-fns";

interface PulseStripProps {
  onModuleClick: (moduleId: string) => void;
}


/**
 * PulseStrip — three flat sections below the Daily Brief, on hairlines like the summary row above it
 * (no bordered boxes). Click one, go to its module. Quiet enough that the Daily Brief stays the hero.
 *
 * A section with nothing to show is one line: its name and one phrase ("Nothing scheduled"), with no
 * empty axis and no blank space under it. Each section is as tall as its content.
 */

/** The one phrase for "nothing in the next four hours". */
export const NEXT_HOURS_EMPTY = "Nothing scheduled";
export const PulseStrip = ({ onModuleClick }: PulseStripProps) => {
  const { vehicles, bookings, payments } = useLocationFilteredFleet();
  const { money } = useMoney();

  // ── Revenue: 30-day booked series + today's collected + prior-period delta ──
  // Uses the same chart data source as the Margin module so numbers line up.
  const { collectedData, revenueData } = useChartData(bookings, payments, "30D");
  const revenue = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayTotal = collectedData.find((d) => d.fullDate === todayStr)?.revenue || 0;
    const rangeTotal = revenueData.reduce((s, d) => s + d.revenue, 0);
    const priorTotal = revenueData.reduce((s, d) => s + d.previousRevenue, 0);
    const deltaPct = priorTotal > 0 ? Math.round(((rangeTotal - priorTotal) / priorTotal) * 100) : null;
    return { todayTotal, rangeTotal, deltaPct };
  }, [collectedData, revenueData]);


  // ── Fleet: out / available / maintenance ──
  // The same split as Pulse: a late return (checked out, past its return) is out, never free, and a car
  // that is out is not counted again as in service.
  const fleet = useMemo(() => {
    const { total, out, available, maintenance } = fleetStatusCounts(vehicles, bookings, new Date());
    return { total, out, available, maintenance };
  }, [vehicles, bookings]);

  // ── Next 4 hours: today's pickups + returns sorted by time ──
  const upcoming = useMemo(() => {
    const now = new Date();
    const horizon = new Date(now.getTime() + 4 * 60 * 60 * 1000);
    const items: { id: string; time: Date; label: string; kind: "pickup" | "return" }[] = [];
    bookings.forEach((b) => {
      const start = new Date(b.start_date);
      const end = new Date(b.end_date);
      if (
        (b.status === "confirmed" || b.status === "pending" || b.status === "active") &&
        isToday(start) &&
        start >= now &&
        start <= horizon
      ) {
        items.push({
          id: `${b.id}-pu`,
          time: start,
          label: b.vehicle_name || b.customer_name || "Pickup",
          kind: "pickup",
        });
      }
      if (
        (b.status === "confirmed" || b.status === "active") &&
        isToday(end) &&
        end >= now &&
        end <= horizon
      ) {
        items.push({
          id: `${b.id}-rt`,
          time: end,
          label: b.vehicle_name || b.customer_name || "Return",
          kind: "return",
        });
      }
    });
    items.sort((a, b) => a.time.getTime() - b.time.getTime());
    return items.slice(0, 3);
  }, [bookings]);

  return (
    // Three columns from 640 px: at 768 the tablet sidebar is a 72 px rail, so there is room, and the
    // third section no longer sits alone on a row of its own.
    <div
      data-testid="pulse-strip"
      className="grid grid-cols-1 items-start border-y border-border/60 divide-y divide-border/60 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
    >
      {/* The tile is about the last 30 days, so it leads with that figure and its change against the
          30 days before, both in the tile body where they can wrap. ("$0 today" beside a 30-day chip
          read as one statement about today, and at 768 px the header clipped the chip's "30d".)
          Today's collected amount is the footnote. */}
      <Tile
        label="Revenue"
        sub="Booked, last 30 days"
        onClick={() => onModuleClick("margin")}
      >
        <span className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-xl font-semibold leading-none tabular-nums text-foreground">
            {money(revenue.rangeTotal)}
          </span>
          {revenue.deltaPct !== null && (
            <span
              className={cn(
                "inline-flex items-center gap-1 text-xs font-medium tabular-nums",
                revenue.deltaPct >= 0 ? "text-success-text" : "text-destructive-text",
              )}
            >
              {revenue.deltaPct >= 0 ? (
                <TrendingUp className="h-3 w-3" aria-hidden />
              ) : (
                <TrendingDown className="h-3 w-3" aria-hidden />
              )}
              <span className="sr-only">{revenue.deltaPct >= 0 ? "up" : "down"}</span>
              {Math.abs(revenue.deltaPct)}%
              <span className="font-normal text-muted-foreground">vs the 30 days before</span>
            </span>
          )}
        </span>
        <RevenueLineChart compact compactRange="30D" compactHeight={56} />
        <span className="mt-1.5 block text-xs text-muted-foreground tabular-nums">
          {money(revenue.todayTotal)} collected today
        </span>
      </Tile>


      <Tile
        label="Fleet"
        sub={fleet.total === 0 ? "No vehicles yet" : `${fleet.out} of ${fleet.total} on rent`}
        onClick={() => onModuleClick("pulse")}
      >
        {fleet.total > 0 && (
          <FleetBar out={fleet.out} available={fleet.available} maintenance={fleet.maintenance} />
        )}
      </Tile>

      <Tile
        label="Next 4 hours"
        sub={upcoming.length > 0 ? `${upcoming.length} scheduled` : NEXT_HOURS_EMPTY}
        onClick={() => onModuleClick("book")}
      >
        {upcoming.length === 0 ? null : (
          <ul className="space-y-1.5">
            {upcoming.map((u) => (
              <li
                key={u.id}
                className="flex items-center gap-2.5 text-sm"
              >
                {u.kind === "pickup" ? (
                  <ArrowUpRight className="h-3.5 w-3.5 text-success-text flex-shrink-0" aria-label="Pickup" />
                ) : (
                  <ArrowDownLeft className="h-3.5 w-3.5 text-warning-text flex-shrink-0" aria-label="Return" />
                )}
                <span className="font-medium text-foreground truncate flex-1 min-w-0">
                  {u.label}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {format(u.time, "h:mm a")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Tile>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────

const Tile = ({
  label,
  sub,
  onClick,
  children,
  className,
}: {
  label: string;
  sub: React.ReactNode;
  onClick: () => void;
  children?: React.ReactNode;
  className?: string;
}) => {
  const hasBody = children !== null && children !== undefined && children !== false;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group flex min-h-[44px] flex-col text-left py-3 sm:px-5 sm:py-4 sm:first:pl-0 sm:last:pr-0",
        "transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        className,
      )}
    >
      <span className={cn("flex w-full items-baseline justify-between gap-2", hasBody && "mb-3")}>
        <span className="text-sm font-semibold text-foreground">{label}</span>
        <span className="text-xs text-muted-foreground truncate">{sub}</span>
      </span>
      {hasBody && <span className="flex w-full flex-col">{children}</span>}
    </button>
  );
};


const FleetBar = ({
  out,
  available,
  maintenance,
}: {
  out: number;
  available: number;
  maintenance: number;
}) => {
  const total = out + available + maintenance;
  if (total === 0) return null;
  const seg = (n: number) => `${(n / total) * 100}%`;
  return (
    <div className="space-y-2">
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
        {out > 0 && <div className="bg-primary" style={{ width: seg(out) }} />}
        {available > 0 && (
          <div className="bg-success/70" style={{ width: seg(available) }} />
        )}
        {maintenance > 0 && (
          <div className="bg-warning/70" style={{ width: seg(maintenance) }} />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <Legend dot="bg-primary" label={`${out} out`} />
        <Legend dot="bg-success/70" label={`${available} free`} />
        {maintenance > 0 && (
          <Legend dot="bg-warning/70" label={`${maintenance} in maintenance`} />
        )}
      </div>
    </div>
  );
};

const Legend = ({ dot, label }: { dot: string; label: string }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className={cn("h-1.5 w-1.5 rounded-full", dot)} />
    {label}
  </span>
);

export default PulseStrip;
