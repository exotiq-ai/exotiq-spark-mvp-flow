import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { HOME_CARD, HOME_CARD_BUTTON } from "@/lib/homeSurface";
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
 * PulseStrip — three cards below the Daily Brief (Revenue, Fleet, Next 4 hours), each a button that opens
 * its module, named for a screen reader by its title, its figure and where it goes. Quiet enough that the
 * Daily Brief stays the hero.
 *
 * A section with nothing to show says so with no empty axis: an empty Next 4 hours lists the next moves
 * after the window, and with none of those either it says so in the card's body, not only in the caption.
 */

/** The one phrase for "nothing in the next four hours". */
export const NEXT_HOURS_EMPTY = "Nothing scheduled";
/** The body of an empty Next 4 hours when nothing comes later either. */
export const NO_MOVES_COMING = "No pickups or returns coming up";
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

  const fleetSub = fleet.total === 0 ? "No vehicles yet" : `${fleet.out} of ${fleet.total} out`;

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
    // about 210 px each, so titles wrapped and captions were cut. Each tile is a card (owner,
    // 2026-12-03); the cards stretch to the row's height, so a row's cards are the same height.
    <div
      data-testid="pulse-strip"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      {/* The tile is about the last 30 days, so it leads with that figure and its change against the
          30 days before. Today's collected amount is the footnote. */}
      <Tile
        label="Revenue"
        sub="Booked, last 30 days"
        ariaLabel={`Revenue: ${money(revenue.rangeTotal)} booked in the last 30 days${
          revenue.deltaPct !== null && revenue.deltaPct !== 0
            ? `, ${revenue.deltaPct > 0 ? "up" : "down"} ${Math.abs(revenue.deltaPct)}% on the 30 days before`
            : ""
        }, ${money(revenue.todayTotal)} collected today. Open Margin`}
        onClick={() => onModuleClick("margin")}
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

      {/* "Out" is Pulse's split: on rent plus late returns, so a late car is out here as it is there. */}
      <Tile
        label="Fleet"
        sub={fleetSub}
        ariaLabel={`Fleet: ${
          fleet.total === 0
            ? "no vehicles yet"
            : `${fleetSub}, ${fleet.available} available${fleet.maintenance > 0 ? `, ${fleet.maintenance} in maintenance` : ""}`
        }. Open Pulse`}
        onClick={() => onModuleClick("pulse")}
      >
        {fleet.total > 0 && (
          <FleetBar out={fleet.out} available={fleet.available} maintenance={fleet.maintenance} />
        )}
      </Tile>

      {/* With nothing now or later the body says so once; the caption would only repeat it. */}
      <Tile
        label="Next 4 hours"
        sub={upcoming.length > 0 ? `${upcoming.length} scheduled` : later.length > 0 ? NEXT_HOURS_EMPTY : undefined}
        ariaLabel={`Next 4 hours: ${
          upcoming.length > 0
            ? `${upcoming.length} scheduled: ${movesText(upcoming, NEAR_TIME)}`
            : later.length > 0
              ? `${NEXT_HOURS_EMPTY.toLowerCase()}. Coming up: ${movesText(later, LATER_TIME)}`
              : NO_MOVES_COMING.toLowerCase()
        }. Open Bookings`}
        onClick={() => onModuleClick("book")}
        className="sm:col-span-2 lg:col-span-1"
      >
        {upcoming.length > 0 ? (
          <MoveList moves={upcoming} timeFormat={NEAR_TIME} />
        ) : later.length > 0 ? (
          <>
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Coming up</span>
            <MoveList moves={later} timeFormat={LATER_TIME} />
          </>
        ) : (
          // Nothing now or later: one muted line in the card's body, so the card is not an empty box.
          <span className="block text-sm text-muted-foreground">{NO_MOVES_COMING}</span>
        )}
      </Tile>
    </div>
  );
};

const NEAR_TIME = "h:mm a";
const LATER_TIME = "MMM d · h:mm a";
/** The moves as words for the card's accessible name ("pickup Porsche 911 at 3:00 PM"). */
const movesText = (moves: UpcomingMove[], timeFormat: string) =>
  moves.map((u) => `${u.kind === "pickup" ? "pickup" : "return"} ${u.label} at ${format(u.time, timeFormat)}`).join(", ");

// Spans, not a list: the card is a button, which may hold only phrasing content. Its name already reads the moves.
const MoveList = ({ moves, timeFormat }: { moves: UpcomingMove[]; timeFormat: string }) => (
  <span className="block space-y-1.5">
    {moves.map((u) => (
      <span key={u.id} className="flex items-center gap-2.5 text-sm">
        {u.kind === "pickup" ? (
          <ArrowUpRight className="h-3.5 w-3.5 text-success-text flex-shrink-0" aria-label="Pickup" />
        ) : (
          <ArrowDownLeft className="h-3.5 w-3.5 text-warning-text flex-shrink-0" aria-label="Return" />
        )}
        <span className="font-medium text-foreground truncate flex-1 min-w-0">{u.label}</span>
        <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
          {format(u.time, timeFormat)}
        </span>
      </span>
    ))}
  </span>
);

// ─────────────────────────────────────────────────────────────────────────────

const Tile = ({
  label,
  sub,
  ariaLabel,
  onClick,
  children,
  className,
}: {
  label: string;
  /** The caption beside the title; none when the body already says it. */
  sub?: React.ReactNode;
  /** The card's name for a screen reader: its title, its figure and where it opens. */
  ariaLabel: string;
  onClick: () => void;
  children?: React.ReactNode;
  className?: string;
}) => {
  const hasBody = children !== null && children !== undefined && children !== false;
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={onClick}
      className={cn(
        "group flex min-h-[44px] flex-col text-left p-4 sm:p-5",
        HOME_CARD,
        HOME_CARD_BUTTON,
        className,
      )}
    >
      {/* The caption wraps under the title when the row is narrow; neither is ever cut. */}
      <span className={cn("flex w-full flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5", hasBody && "mb-3")}>
        <span className="whitespace-nowrap text-sm font-semibold text-foreground">{label}</span>
        {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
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
  // Spans with block display throughout: this sits inside the card's button, which may hold only phrasing content.
  return (
    <span className="block space-y-2">
      <span className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
        {out > 0 && <span className="block bg-primary" style={{ width: seg(out) }} />}
        {available > 0 && (
          <span className="block bg-success/70" style={{ width: seg(available) }} />
        )}
        {maintenance > 0 && (
          <span className="block bg-warning/70" style={{ width: seg(maintenance) }} />
        )}
      </span>
      {/* The counts as rows, figures on the right, like a short table under the bar. */}
      <span className="block space-y-1 text-xs text-muted-foreground">
        <Legend dot="bg-primary" label="Out" count={out} />
        <Legend dot="bg-success/70" label="Available" count={available} />
        {maintenance > 0 && <Legend dot="bg-warning/70" label="In maintenance" count={maintenance} />}
      </span>
    </span>
  );
};

const Legend = ({ dot, label, count }: { dot: string; label: string; count: number }) => (
  <span className="flex items-center gap-1.5">
    <span className={cn("h-1.5 w-1.5 rounded-full", dot)} aria-hidden />
    <span className="flex-1">{label}</span>
    <span className="tabular-nums text-foreground">{count}</span>
  </span>
);

export default PulseStrip;
