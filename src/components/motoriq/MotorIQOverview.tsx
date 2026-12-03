import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useMoney } from "@/hooks/useMoney";
import type { MotorIQState } from "@/hooks/useMotorIQ";
import { SEGMENT_LABELS } from "@/lib/eventImpact";
import { formatDay, formatDayRange } from "@/lib/statusLabels";
import { placeName } from "@/lib/motoriq/voice";
import type { InsightAction, PriceRecommendation, VehicleFacts } from "@/lib/motoriq/types";
import { cn } from "@/lib/utils";
import { KpiRail } from "@/components/common/KpiRail";
import { bookedAheadCell } from "@/lib/motoriqPricingView";
import {
  SECTION_CARD,
  SECTION_CARD_EMPTY,
  SECTION_CARD_FOOTER_BUTTON,
  SECTION_CARD_HEADER,
  SECTION_CARD_INSET,
  SECTION_CARD_LIST,
  SECTION_CARD_ROW_BUTTON,
} from "@/lib/homeSurface";
import { carLocationLabels } from "@/lib/carLocations";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { InlineList } from "@/components/common/InlineList";
import { InsightCard } from "./InsightCard";
import { OutcomesCard } from "./OutcomesCard";
import { UtilizationRateChart } from "./UtilizationRateChart";

interface Props {
  state: MotorIQState;
  canApply: boolean;
  onApplyRates: (vehicleIds?: string[]) => void;
  onOpenVehicle: (vehicleId: string) => void;
  onOpenTab: (tab: "pricing" | "forecast" | "calendar") => void;
}

/** "all locations" opens a line: capital first letter, the rest (a place name) as written. */
const capitalFirst = (text: string) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);
const pc = (x: number | null | undefined) => (x == null ? "n/a" : `${Math.round(x * 100)}%`);

export const MotorIQOverview = ({ state, canApply, onApplyRates, onOpenVehicle, onOpenTab }: Props) => {
  const { money } = useMoney();
  const { snapshot } = state;
  // The team's vehicles and locations, for the location on each car's second line.
  const { vehicles: fleetVehicles, locations } = useLocationFilteredFleet();
  const [showAllCars, setShowAllCars] = useState(false);
  const [chartOpen, setChartOpen] = useState(false);

  const recById = useMemo(() => new Map((snapshot?.recommendations ?? []).map((r) => [r.vehicleId, r])), [snapshot]);

  const cars = useMemo(() => {
    if (!snapshot) return [];
    const rank = (v: VehicleFacts) => {
      const r = recById.get(v.id);
      if (!r) return 3;
      if (r.action !== "hold") return 0;
      if (r.eventRates.length) return 1;
      return 2;
    };
    return snapshot.facts.vehicles
      .filter((v) => !v.outOfService)
      .sort((a, b) => rank(a) - rank(b) || Math.abs(recById.get(b.id)?.changePct ?? 0) - Math.abs(recById.get(a.id)?.changePct ?? 0) || (a.forward7.share ?? 0) - (b.forward7.share ?? 0));
  }, [snapshot, recById]);

  // Two cars can share a name at two locations: with more than one location in view, each row names its own.
  const carPlaces = useMemo(() => carLocationLabels(cars.map((v) => v.id), fleetVehicles, locations), [cars, fleetVehicles, locations]);

  if (!snapshot) return null;
  const f = snapshot.facts;
  const baseChanges = snapshot.recommendations.filter((r) => r.action !== "hold" && r.confidence !== "low").length;
  const eventQuotes = snapshot.recommendations.filter((r) => r.eventRates.length > 0).length;
  // No booked days ahead is $0, not "n/a"; the hint compares with the last 30 days.
  const bookedAhead = bookedAheadCell({ next: f.fleet.bookedRevenueNext30.value, last: f.fleet.earnedLast30.value }, money);

  const handleAction = (a: InsightAction) => {
    if (a.kind === "apply-rates") onApplyRates(a.vehicleIds);
    else if (a.kind === "open-vehicle" && a.vehicleIds?.[0]) onOpenVehicle(a.vehicleIds[0]);
    else if (a.kind === "open-pricing") onOpenTab("pricing");
    else if (a.kind === "open-forecast") onOpenTab("forecast");
    else if (a.kind === "open-calendar") onOpenTab("calendar");
  };

  const shownCars = showAllCars ? cars : cars.slice(0, 8);
  const leftOut = f.vehicles.length - cars.length;
  // The sort note only when the sort means something: at least one car has a change to decide on.
  const needsDecision = cars.some((v) => { const r = recById.get(v.id); return !!r && r.action !== "hold"; });

  return (
    <div className="space-y-5">
      {/* The read: a plain surface. The one orange mark says MotorIQ wrote it; the line beside it says from what. */}
      <section className="rounded-xl border bg-card p-4" aria-label="MotorIQ summary">
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-text" role="img" aria-label="Written by MotorIQ" />
          <span>{capitalFirst(snapshot.scope)} · as of {formatDay(snapshot.asOf)} ({placeName(snapshot.timeZone)} time)</span>
        </p>
        <p className="mt-1.5 text-base font-semibold leading-snug sm:text-lg">{snapshot.summary}</p>
        {(!state.eventsReady || state.blockedUnavailable) && (
          <p className="mt-1 text-xs text-muted-foreground">
            {!state.eventsReady ? "Checking events in your markets... " : ""}
            {state.blockedUnavailable ? "Blocked dates could not be read, so days you blocked count as available. " : ""}
          </p>
        )}
        <details className="group mt-2 text-xs text-muted-foreground">
          <summary className="inline-flex min-h-10 cursor-pointer select-none list-none items-center gap-1 py-1.5 hover:text-foreground lg:min-h-8 [&::-webkit-details-marker]:hidden"><ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" aria-hidden="true" /> How MotorIQ decides</summary>
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            <li>Everything here is computed from your own bookings, vehicles and blocked dates. Nothing comes from a stored "utilization" or "suggested rate" value.</li>
            <li><strong>Base rates</strong> move only when the next 7 days are filling clearly faster or slower than they normally do at this point in the week (your last 60 days), and never by more than +25% or -15% at once.</li>
            <li>A car is not raised when guests have recently booked it below its listed rate, or when it is hardly booked at all.</li>
            <li><strong>Events</strong> are shown as quotes for their specific dates, never as a silent change to your base rate. Only events we could confirm count, and we apply half of their modeled effect because that model is not yet calibrated on your results.</li>
            <li>When there is not enough data to be sure, MotorIQ says "hold" and tells you why.</li>
          </ul>
        </details>
      </section>

      {/* Key numbers */}
      {/* Each figure's second line says what it is made of (blocked days are excluded from "available"). */}
      <KpiRail
        label="Key numbers"
        className="border-b border-border pb-4"
        items={[
          { key: "forward7", label: "Next 7 days booked", value: pc(f.fleet.forward7.share), hint: `${f.fleet.forward7.booked} of ${f.fleet.forward7.available} car-days` },
          { key: "trailing30", label: "Utilization, last 30 days", value: pc(f.fleet.trailing30.share), hint: "booked days ÷ available days" },
          {
            key: "booked-ahead",
            label: "Booked ahead, next 30 days",
            value: bookedAhead.value,
            hint: bookedAhead.hint,
          },
          {
            key: "rate-changes",
            label: "Rate changes suggested",
            value: String(baseChanges),
            hint: eventQuotes ? `+ event quotes for ${eventQuotes} cars` : "no event quotes",
          },
        ]}
      />

      {/* What deserves attention */}
      <section aria-label="What deserves attention">
        <div className="mb-2 flex items-center justify-between gap-2">
          {/* A section heading outranks the card titles (text-base semibold) under it. */}
          <h2 className="text-lg font-semibold">What deserves your attention</h2>
          {canApply && baseChanges > 0 && (
            <Button size="sm" className="min-h-10 lg:min-h-9" onClick={() => onApplyRates(undefined)}>Review all rate changes</Button>
          )}
        </div>
        {snapshot.insights.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing needs attention right now: bookings are filling at their usual pace and no confirmed event is about to change demand.
          </p>
        ) : (
          // A flat ranked list (most important first), like Pulse's Attention list: one hairline row per
          // insight with its sentence, its actions and where it comes from. It was a grid of same-size
          // icon cards that left a hole when four wrapped three and one.
          <ol className="divide-y divide-border border-y border-border">
            {snapshot.insights.map((i) => (
              <li key={i.id}>
                <InsightCard insight={i} onAction={handleAction} canApply={canApply} />
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* What the tenant's own rate changes did (only once there is something to report) */}
      {snapshot.outcomes && <OutcomesCard outcomes={snapshot.outcomes} />}

      {/* Cars: one card (src/lib/homeSurface.ts), as Home's lists are: the title, its count and the sort note in
          the header row, the column names once, the rows on hairlines inside it. The insights above stay prose. */}
      <section aria-labelledby="motoriq-your-cars" className={SECTION_CARD}>
        {/* The sort note wraps under the title on a phone, at the left (not pushed to the right of a line of its own). */}
        <div className={cn(SECTION_CARD_HEADER, "justify-between gap-x-3")}>
          <div className="flex items-baseline gap-2">
            <h2 id="motoriq-your-cars" className="text-lg font-semibold">Your cars</h2>
            {/* The count beside the heading, not in it; cars in maintenance are not priced, so say so. */}
            <span className="text-sm text-muted-foreground tabular-nums">
              {leftOut > 0 ? `${cars.length} of ${cars.length + leftOut}` : cars.length}
            </span>
          </div>
          {needsDecision && <span className="text-xs text-muted-foreground">Sorted: needs a decision first</span>}
        </div>
        {cars.length === 0 ? (
          <p className={SECTION_CARD_EMPTY}>No cars to price: every car is in maintenance.</p>
        ) : (
          <>
            {/* From lg the figures are columns: their names once, here, not on every row. */}
            <div aria-hidden="true" className={cn("hidden border-t border-border/60 py-2 text-xs text-muted-foreground lg:grid lg:gap-3", SECTION_CARD_INSET, CAR_COLUMNS)}>
              <span>Car</span>
              <span>Next 7 days</span>
              <span>Last 30 days</span>
              <span>Listed rate</span>
              <span>Suggestion</span>
            </div>
            <ul className={SECTION_CARD_LIST}>
              {shownCars.map((v) => (
                <CarRow key={v.id} v={v} place={carPlaces.get(v.id)} rec={recById.get(v.id)} money={money} onOpen={() => onOpenVehicle(v.id)} />
              ))}
            </ul>
          </>
        )}
        {cars.length > 8 && (
          <Button variant="ghost" className={cn(SECTION_CARD_FOOTER_BUTTON, "h-10 gap-1 text-xs")} onClick={() => setShowAllCars((s) => !s)}>
            {showAllCars ? "Show fewer" : `Show all ${cars.length} cars`}
            <ChevronDown className={cn("h-3 w-3 transition-transform", showAllCars && "rotate-180")} aria-hidden="true" />
          </Button>
        )}
      </section>

      {/* The chart, kept but compact and collapsed: a white surface with an edge, like the summary card above. */}
      <Collapsible open={chartOpen} onOpenChange={setChartOpen} className="rounded-xl border bg-card">
        <CollapsibleTrigger asChild>
          <button type="button" className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left">
            <span>
              <span className="block text-sm font-medium">Price vs. utilization</span>
              <span className="block text-xs text-muted-foreground">Each car against similar cars in its market</span>
            </span>
            <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", chartOpen && "rotate-180")} aria-hidden="true" />
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent className="px-4 pb-4">
          <UtilizationRateChart vehicles={f.vehicles} onSelect={onOpenVehicle} />
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
};

/**
 * The five columns from lg: the header row and every car row share them, and both sit on the card's inset, so a
 * row's content and the header's start at the same edge while the row's hover runs edge to edge on the card.
 */
const CAR_COLUMNS = "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_minmax(0,1.4fr)]";

const CarRow = ({ v, place, rec, money, onOpen }: { v: VehicleFacts; place?: string; rec?: PriceRecommendation; money: (n: number) => string; onOpen: () => void }) => {
  // Five columns only from lg, under one header row; their names are not repeated per row there. Below lg the
  // name and group take the first line and the figures sit two by two under it, each with its short label.
  const label = "block text-xs text-muted-foreground lg:sr-only";
  return (
    <li>
      <button type="button" onClick={onOpen} className={cn("flex min-h-14 flex-col gap-2 py-3 lg:grid lg:items-center lg:gap-3", SECTION_CARD_ROW_BUTTON, CAR_COLUMNS)} aria-label={`${place ? `${v.name}, ${place}` : v.name}: open rate editor`}>
        <span className="min-w-0">
          {/* The name wraps rather than being cut: in the card, at 1024 px a long name ("… Huracán EVO") is 10 px
              wider than its column. */}
          <span className="row-title block text-sm">{v.name}</span>
          <InlineList className="text-xs text-muted-foreground" items={[SEGMENT_LABELS[v.segment], place]} />
        </span>
        <span className="grid grid-cols-2 gap-x-4 gap-y-2 lg:contents">
          <span>
            <span className={label}>Next 7 days</span>
            <span className="text-sm tabular-nums">{pc(v.forward7.share)}</span>
          </span>
          <span>
            <span className={label}>Last 30 days</span>
            <span className="text-sm tabular-nums">{pc(v.trailing30.share)}</span>
          </span>
          <span>
            <span className={label}>Listed rate</span>
            <span className="text-sm tabular-nums">{money(v.currentRate)}</span>
          </span>
          <span className="min-w-0"><Suggestion rec={rec} money={money} /></span>
        </span>
      </button>
    </li>
  );
};

const Suggestion = ({ rec, money }: { rec?: PriceRecommendation; money: (n: number) => string }) => {
  if (!rec) return <span className="text-xs text-muted-foreground">No suggestion</span>;
  const quote = rec.eventRates[0];
  return (
    <span className="flex flex-col gap-0.5">
      {rec.action === "hold" ? (
        <span className="text-xs text-muted-foreground">Keep rate</span>
      ) : (
        <span className="text-xs font-semibold tabular-nums text-foreground">
          {rec.action === "raise" ? "Raise" : "Lower"} to {money(rec.recommendedRate)} ({rec.changePct > 0 ? "+" : ""}{Math.round(rec.changePct * 100)}%)
        </span>
      )}
      {quote && <span className="text-xs text-muted-foreground">{formatDayRange(quote.from, quote.to)}: quote {money(quote.rate)}</span>}
    </span>
  );
};

export default MotorIQOverview;
