import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { fleetStatusCounts } from "@/lib/fleetMetrics";
import { useChartData } from "@/hooks/useChartData";
import { useMoney } from "@/hooks/useMoney";
import { RevenueLineChart } from "@/components/charts/RevenueLineChart";
import { ArrowUpRight, ArrowDownLeft } from "lucide-react";
import { format } from "date-fns";
import { upcomingMoves, type UpcomingMove } from "@/lib/homeUpcoming";
import { DeltaChip } from "./widgets/DeltaChip";

interface PulseStripProps {
  onModuleClick: (moduleId: string) => void;
}


/**
 * PulseStrip — three flat sections below the Daily Brief, on hairlines like the summary row above it
 * (no bordered boxes). Click one, go to its module. Quiet enough that the Daily Brief stays the hero.
 *
 * A section with nothing to show says so in one phrase ("Nothing scheduled") with no empty axis; an
 * empty Next 4 hours lists the next moves after the window instead of leaving the cell blank.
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

  // ── Next 4 hours: pickups + returns by time; when there are none, the next few after the window ──
  const { upcoming, later } = useMemo(() => {
    const now = new Date();
    const horizon = new Date(now.getTime() + 4 * 60 * 60 * 1000);
    const upcoming = upcomingMoves(bookings, now, horizon);
    return { upcoming, later: upcoming.length === 0 ? upcomingMoves(bookings, horizon) : [] };
  }, [bookings]);

  return (
    // Below lg: one column on a phone; from 640 px Revenue and Fleet side by side with Next 4 hours
    // across the row beneath. Three columns only from lg: at 768 three columns beside the rail were
    // about 210 px each, so titles wrapped and captions were cut. The tiles stretch to the row's
    // height, so the rules between them are the same length.
    <div
      data-testid="pulse-strip"
      className="grid grid-cols-1 border-y border-border/60 sm:grid-cols-2 lg:grid-cols-3"
    >
      {/* The tile is about the last 30 days, so it leads with that figure and its change against the
          30 days before. Today's collected amount is the footnote. */}
      <Tile
        label="Revenue"
        sub="Booked, last 30 days"
        onClick={() => onModuleClick("margin")}
        className="sm:pr-5"
      >
        <span className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-xl font-semibold leading-none tabular-nums text-foreground">
            {money(revenue.rangeTotal)}
          </span>
          {/* The same change chip as the digest and the summary row above. */}
          {revenue.deltaPct !== null && revenue.deltaPct !== 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <DeltaChip delta={revenue.deltaPct} unit="%" title="vs the 30 days before" />
              <span>vs the 30 days before</span>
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
        className="border-t border-border/60 sm:border-l sm:border-t-0 sm:pl-5 lg:pr-5"
      >
        {fleet.total > 0 && (
          <FleetBar out={fleet.out} available={fleet.available} maintenance={fleet.maintenance} />
        )}
      </Tile>

      <Tile
        label="Next 4 hours"
        sub={upcoming.length > 0 ? `${upcoming.length} scheduled` : NEXT_HOURS_EMPTY}
        onClick={() => onModuleClick("book")}
        className="border-t border-border/60 sm:col-span-2 lg:col-span-1 lg:border-l lg:border-t-0 lg:pl-5"
      >
        {upcoming.length > 0 ? (
          <MoveList moves={upcoming} timeFormat="h:mm a" />
        ) : later.length > 0 ? (
          <>
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Coming up</span>
            <MoveList moves={later} timeFormat="MMM d · h:mm a" />
          </>
        ) : null}
      </Tile>
    </div>
  );
};

const MoveList = ({ moves, timeFormat }: { moves: UpcomingMove[]; timeFormat: string }) => (
  <ul className="space-y-1.5">
    {moves.map((u) => (
      <li key={u.id} className="flex items-center gap-2.5 text-sm">
        {u.kind === "pickup" ? (
          <ArrowUpRight className="h-3.5 w-3.5 text-success-text flex-shrink-0" aria-label="Pickup" />
        ) : (
          <ArrowDownLeft className="h-3.5 w-3.5 text-warning-text flex-shrink-0" aria-label="Return" />
        )}
        <span className="font-medium text-foreground truncate flex-1 min-w-0">{u.label}</span>
        <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
          {format(u.time, timeFormat)}
        </span>
      </li>
    ))}
  </ul>
);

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
        "group flex min-h-[44px] flex-col text-left py-3 sm:py-4",
        "transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        className,
      )}
    >
      {/* The caption wraps under the title when the row is narrow; neither is ever cut. */}
      <span className={cn("flex w-full flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5", hasBody && "mb-3")}>
        <span className="whitespace-nowrap text-sm font-semibold text-foreground">{label}</span>
        <span className="text-xs text-muted-foreground">{sub}</span>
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
      {/* The counts as rows, figures on the right, like a short table under the bar. */}
      <ul className="space-y-1 text-xs text-muted-foreground">
        <Legend dot="bg-primary" label="Out" count={out} />
        <Legend dot="bg-success/70" label="Free" count={available} />
        {maintenance > 0 && <Legend dot="bg-warning/70" label="In maintenance" count={maintenance} />}
      </ul>
    </div>
  );
};

const Legend = ({ dot, label, count }: { dot: string; label: string; count: number }) => (
  <li className="flex items-center gap-1.5">
    <span className={cn("h-1.5 w-1.5 rounded-full", dot)} aria-hidden />
    <span className="flex-1">{label}</span>
    <span className="tabular-nums text-foreground">{count}</span>
  </li>
);

export default PulseStrip;
