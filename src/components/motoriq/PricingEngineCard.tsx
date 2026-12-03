import { useMemo, useState } from "react";
import { Calendar, Check, ChevronDown, ChevronRight, Copy, Pencil, Tag, TrendingDown, TrendingUp, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useMoney } from "@/hooks/useMoney";
import type { MotorIQState } from "@/hooks/useMotorIQ";
import { SEGMENT_LABELS } from "@/lib/eventImpact";
import { formatDayRange } from "@/lib/statusLabels";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import { Link } from "react-router-dom";
import { plainEventName } from "@/lib/eventImpact";
import type { EventRate, PriceRecommendation, VehicleFacts } from "@/lib/motoriq/types";
import { quoteState, type RateOverride } from "@/lib/motoriq/dateRates";
import { useRateOverrideActions } from "@/hooks/useRateOverrideActions";
import { cn } from "@/lib/utils";
import { describeError } from "@/lib/describeError";
import { defaultPricingFilter, groupEventQuotes, pricingFilterOptions, pricingRowsShown, PRICING_PAGE_SIZE, type PricingFilter } from "@/lib/motoriqPricingView";
import { FilterChips } from "@/components/dashboard/settings/FilterChips";
import { carLocationLabels } from "@/lib/carLocations";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";

type Filter = PricingFilter;

interface Props {
  state: MotorIQState;
  canApply: boolean;
  onApplyRates: (vehicleIds?: string[]) => void;
  onEditRate: (vehicleId: string) => void;
}

const pc = (x: number | null | undefined) => (x == null ? "n/a" : `${Math.round(x * 100)}%`);
const CONF = { high: "High confidence", medium: "Medium confidence", low: "Low confidence" } as const;

export const PricingEngineCard = ({ state, canApply, onApplyRates, onEditRate }: Props) => {
  const { money } = useMoney();
  // null until the operator picks a view; until then the first view that has something in it is shown.
  const [pickedFilter, setPickedFilter] = useState<Filter | null>(null);
  const [showAll, setShowAll] = useState(false);
  const { snapshot } = state;
  const { apply, revoke } = useRateOverrideActions();
  const [busy, setBusy] = useState<string | null>(null);
  const { vehicles: fleetVehicles, locations } = useLocationFilteredFleet();

  const overridesByCar = useMemo(() => {
    const m = new Map<string, RateOverride[]>();
    for (const o of state.activeRateOverrides) m.set(o.vehicle_id, [...(m.get(o.vehicle_id) ?? []), o]);
    return m;
  }, [state.activeRateOverrides]);

  const run = async (key: string, work: () => Promise<void>, done: string) => {
    setBusy(key);
    try { await work(); toast.success(done); } catch (e) { toast.error(describeError(e, "Could not save the date rate.")); } finally { setBusy(null); }
  };
  const applyQuote = (r: PriceRecommendation, e: EventRate) =>
    run(`${r.vehicleId}|${e.from}`, () => apply({
      vehicleId: r.vehicleId, from: e.from, to: e.to, rate: e.rate, source: "motoriq",
      reason: e.names.slice(0, 2).join(", "), eventRef: `${e.names[0] ?? "event"}|${e.from}`,
    }).then(() => undefined), `Applied for ${formatDayRange(e.from, e.to)}`);
  const revert = (id: string) => run(id, () => revoke(id), "Date rate removed");

  const rows = useMemo(() => {
    if (!snapshot) return [];
    const byId = new Map(snapshot.facts.vehicles.map((v) => [v.id, v]));
    return snapshot.recommendations
      .map((r) => ({ r, v: byId.get(r.vehicleId)! }))
      .filter((x) => x.v)
      .sort((a, b) => {
        const rank = (x: { r: PriceRecommendation }) => (x.r.action !== "hold" ? 0 : x.r.eventRates.length ? 1 : 2);
        return rank(a) - rank(b) || Math.abs(b.r.changePct) - Math.abs(a.r.changePct) || a.v.name.localeCompare(b.v.name);
      });
  }, [snapshot]);

  // Two cars can share a name at two locations: with more than one location in view, each row names its own.
  const carPlaces = useMemo(() => carLocationLabels(rows.map((x) => x.v.id), fleetVehicles, locations), [rows, fleetVehicles, locations]);

  if (!snapshot) return null;

  const counts = {
    all: rows.length,
    changes: rows.filter((x) => x.r.action !== "hold").length,
    quotes: rows.filter((x) => x.r.eventRates.length > 0).length,
    holds: rows.filter((x) => x.r.action === "hold").length,
  };
  // Cars in maintenance are not priced; say so, so "All cars 52" beside "54 vehicles" in Pulse adds up.
  const inMaintenance = snapshot.facts.vehicles.filter((v) => v.outOfService).length;
  const filter: Filter = pickedFilter ?? defaultPricingFilter(counts);
  const matching = rows.filter((x) =>
    filter === "all" ? true : filter === "changes" ? x.r.action !== "hold" : filter === "quotes" ? x.r.eventRates.length > 0 : x.r.action === "hold",
  );
  // Ten cars at a time: every car as a full card made a 17,000 px page on a phone.
  const shown = pricingRowsShown(matching, showAll);
  // Event quotes are grouped under their event: one header, then one compact line per car. Cars with no
  // rate change only; a car whose base rate should also move keeps its full card, above the groups.
  const quoteChanges = filter === "quotes" ? matching.filter((x) => x.r.action !== "hold") : [];
  const quoteGroups = filter === "quotes"
    ? groupEventQuotes(matching.filter((x) => x.r.action === "hold"), (x) => x.r.eventRates)
    : [];
  const longestGroup = Math.max(0, ...quoteGroups.map((g) => g.items.length));

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success("Quote copied"); } catch { toast.error("Could not copy"); }
  };

  const rowFor = (r: PriceRecommendation, v: VehicleFacts) => (
    <Row
      key={r.vehicleId} r={r} v={v} place={carPlaces.get(r.vehicleId)} money={money} canApply={canApply}
      overrides={overridesByCar.get(r.vehicleId) ?? []} busy={busy}
      onApply={() => onApplyRates([r.vehicleId])} onEdit={() => onEditRate(r.vehicleId)} onCopy={copy}
      onApplyQuote={(e) => applyQuote(r, e)} onRevert={revert}
    />
  );

  return (
    <div className="space-y-4">
      <section className="rounded-xl border bg-card p-4" aria-label="Rates for the next 7 days">
        {/* Its own headline: the Overview's summary sentence is not repeated here (round 3, F14). */}
        <p className="text-base font-semibold leading-snug sm:text-lg">
          {counts.changes > 0
            ? `${counts.changes} rate ${counts.changes === 1 ? "change is" : "changes are"} suggested for the next 7 days`
            : "No rate changes are suggested for the next 7 days"}
          {counts.quotes > 0 ? `, and ${counts.quotes} ${counts.quotes === 1 ? "car has" : "cars have"} event quotes.` : "."}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Every suggestion below shows what it rests on. Base-rate changes come from how fast the week is filling compared with your usual pace; event premiums are quotes for specific dates. Apply one and it prices only those dates; your base rate never changes.
          {inMaintenance > 0 && ` ${inMaintenance} ${inMaintenance === 1 ? "car in maintenance is" : "cars in maintenance are"} not priced.`}
        </p>
        {/* Rate tiers are set per car in Fleet; MotorIQ's own tab for them only said they had moved. */}
        <p className="mt-1 text-sm">
          <Link
            to={moduleIdToPath("fleet", { tab: "pricing" })}
            className="inline-flex min-h-10 items-center text-primary-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-0"
          >
            Rate tiers are in Fleet → Pricing
          </Link>
        </p>
        {canApply && counts.changes > 0 && (
          <Button className="mt-3 min-h-10" onClick={() => onApplyRates(undefined)}><TrendingUp className="mr-1.5 h-4 w-4" aria-hidden="true" />Review {counts.changes} rate {counts.changes === 1 ? "change" : "changes"}</Button>
        )}
      </section>

      {/* The shared filter chips (as Team Hub's Directory). Only filters that narrow the list are offered: a
          "Rate changes 0" and a "Keep as is" equal to "All cars" are left out (round 5, opus-B R5-4, R5-5). */}
      <FilterChips
        label="Filter cars"
        options={pricingFilterOptions(counts, pickedFilter ?? undefined)}
        value={filter}
        onChange={(id) => { setPickedFilter(id); setShowAll(false); }}
      />

      {matching.length === 0 ? (
        <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nothing in this view.</div>
      ) : filter === "quotes" ? (
        <>
          {quoteChanges.length > 0 && (
            <ul className="divide-y divide-border/60 rounded-xl border bg-card">
              {quoteChanges.map(({ r, v }) => rowFor(r, v))}
            </ul>
          )}
          {quoteGroups.map((g) => (
            <section key={g.key} aria-label={`${plainEventName(g.eventName)}, ${formatDayRange(g.from, g.to)}`} className="overflow-hidden rounded-xl border bg-card">
              <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border/60 px-4 py-3">
                <h2 className="min-w-0 text-base font-semibold">
                  <Calendar className="mr-1.5 inline h-4 w-4 align-[-2px] text-muted-foreground" aria-hidden="true" />
                  {plainEventName(g.eventName)}
                </h2>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {formatDayRange(g.from, g.to)} <span className="whitespace-nowrap">· {g.premiumLabel}</span>{" "}
                  <span className="whitespace-nowrap">· {g.items.length} {g.items.length === 1 ? "car" : "cars"}</span>
                </p>
              </header>
              <ul className="divide-y divide-border/60">
                {pricingRowsShown(g.items, showAll).map(({ row: { r }, quote }) => (
                  <QuoteRow
                    key={r.vehicleId} r={r} e={quote} place={carPlaces.get(r.vehicleId)} money={money} canApply={canApply}
                    overrides={overridesByCar.get(r.vehicleId) ?? []} busy={busy}
                    onEdit={() => onEditRate(r.vehicleId)} onCopy={copy}
                    onApplyQuote={() => applyQuote(r, quote)} onRevert={revert}
                  />
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : (
        <ul className="divide-y divide-border/60 rounded-xl border bg-card">
          {shown.map(({ r, v }) => rowFor(r, v))}
        </ul>
      )}
      {(filter === "quotes" ? longestGroup : matching.length) > PRICING_PAGE_SIZE && (
        <Button variant="ghost" className="h-10 w-full gap-1 text-xs" aria-expanded={showAll} onClick={() => setShowAll((s) => !s)}>
          {showAll ? "Show fewer" : `Show all ${matching.length} cars`}
          <ChevronDown className={cn("h-3 w-3 transition-transform", showAll && "rotate-180")} aria-hidden="true" />
        </Button>
      )}
    </div>
  );
};

const Row = ({ r, v, place, money, canApply, overrides, busy, onApply, onEdit, onCopy, onApplyQuote, onRevert }: {
  r: PriceRecommendation; v: VehicleFacts; place?: string; money: (n: number) => string; canApply: boolean;
  overrides: RateOverride[]; busy: string | null;
  onApply: () => void; onEdit: () => void; onCopy: (t: string) => void;
  onApplyQuote: (e: EventRate) => void; onRevert: (id: string) => void;
}) => {
  const change = r.action !== "hold";
  // Which of this car's active date rates are an exact applied quote (shown on the quote itself); the rest are listed below.
  const shownIds = new Set(r.eventRates.map((e) => quoteState(overrides, e).applied?.id).filter(Boolean));
  const others = overrides.filter((o) => !shownIds.has(o.id));
  return (
    <li className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="truncate font-medium">{r.name}</div>
          <div className="text-xs text-muted-foreground">
            {SEGMENT_LABELS[v.segment]}{place ? ` · ${place}` : ""} · next 7 days {pc(v.forward7.share)} booked · last 30 days {pc(v.trailing30.share)}
          </div>
        </div>
        {/* Left-aligned on a phone, where this block wraps under the car name; right-aligned beside it from sm. */}
        <div className="sm:text-right">
          {change ? (
            <div className="flex items-center gap-1 text-base font-semibold tabular-nums text-foreground sm:justify-end">
              {r.action === "raise" ? <TrendingUp className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> : <TrendingDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
              {money(r.currentRate)} to {money(r.recommendedRate)} <span className="text-xs font-normal">({r.changePct > 0 ? "+" : ""}{Math.round(r.changePct * 100)}%)</span>
            </div>
          ) : (
            <div className="text-base font-semibold tabular-nums">Keep {money(r.currentRate)}</div>
          )}
          <div className="text-xs text-muted-foreground">{CONF[r.confidence]}</div>
        </div>
      </div>

      {(r.eventRates.length > 0 || others.length > 0) && (
        <ul className="mt-2.5 space-y-1.5">
          {r.eventRates.map((e) => {
            const { applied, manual, stale } = quoteState(overrides, e);
            const key = `${r.vehicleId}|${e.from}`;
            return (
              <li key={`${e.from}-${e.to}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                <span className="min-w-0">
                  <Calendar className="mr-1.5 inline h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <strong>{formatDayRange(e.from, e.to)}</strong>: quote {money(e.rate)} <span className="text-xs text-muted-foreground">(+{e.premiumPct}% · {e.names.slice(0, 2).map(plainEventName).join(", ")})</span>
                  {applied && !stale && <span className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-success-text"><Check className="h-3 w-3" aria-hidden="true" />Applied</span>}
                  {stale && <span className="ml-2 text-xs text-warning-text">Applied at {money(Number(applied!.daily_rate))}; the quote has moved</span>}
                  {manual && <span className="ml-2 text-xs text-muted-foreground">You set {money(Number(manual.daily_rate))} by hand for these dates, which takes priority.</span>}
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  {canApply && applied && (
                    <Button size="sm" variant="ghost" className="h-10 px-2 text-xs lg:h-8" disabled={busy === applied.id} onClick={() => onRevert(applied.id)}><Undo2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />Revert</Button>
                  )}
                  {canApply && (!applied || stale) && !manual && (
                    <Button size="sm" variant="outline" className="h-10 px-2.5 text-xs lg:h-8" disabled={busy === key} onClick={() => onApplyQuote(e)}>{stale ? "Update" : "Apply quote"}</Button>
                  )}
                  <Button size="sm" variant="ghost" className="h-10 w-10 px-0 lg:h-8 lg:w-8" onClick={() => onCopy(`${formatDayRange(e.from, e.to)}: ${money(e.rate)}/day`)} aria-label={`Copy quote for ${formatDayRange(e.from, e.to)}`}><Copy className="h-3.5 w-3.5" aria-hidden="true" /></Button>
                </span>
              </li>
            );
          })}
          {others.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
              <span className="min-w-0">
                <Tag className="mr-1.5 inline h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                <strong>{formatDayRange(o.start_date, o.end_date)}</strong>: {money(Number(o.daily_rate))}/day <span className="text-xs text-muted-foreground">({o.source === "manual" ? "set by hand" : "MotorIQ quote"}{o.reason ? ` · ${o.reason}` : ""})</span>
              </span>
              {canApply && <Button size="sm" variant="ghost" className="h-10 px-2 text-xs lg:h-8" disabled={busy === o.id} onClick={() => onRevert(o.id)}><Undo2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />Revert</Button>}
            </li>
          ))}
        </ul>
      )}

      <details className="group mt-2 text-xs text-muted-foreground">
        <summary className="flex min-h-10 cursor-pointer select-none list-none items-center gap-1 py-1.5 hover:text-foreground lg:min-h-8 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
          Why {change ? "this change" : "keep it"}?
        </summary>
        <div className="space-y-2 pt-1">
          {r.drivers.filter((d) => d.effectPct !== 0 || d.id === "realization").map((d) => (
            <p key={d.id}><span className="font-medium text-foreground">{d.label}.</span> {d.detail} <span className="opacity-70">Based on {d.provenance.source} ({d.provenance.n}), as of {d.provenance.asOf}.</span></p>
          ))}
          {r.holdReasons.map((h, i) => <p key={i}>{h}</p>)}
          {r.estimate && <p><span className="font-medium text-foreground">If it works:</span> about +{money(r.estimate.extraRevenue)} this week. {r.estimate.assumption}</p>}
          {r.drivers.every((d) => d.effectPct === 0) && r.holdReasons.length === 0 && <p>No signal in your recent bookings points clearly up or down.</p>}
        </div>
      </details>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {change && canApply && <Button size="sm" variant="outline" className="min-h-10 border-primary/50 lg:min-h-9" onClick={onApply}>Apply {money(r.recommendedRate)}</Button>}
        <Button size="sm" variant="outline" className="min-h-10 lg:min-h-9" onClick={onEdit}><Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />Edit rate</Button>
      </div>
    </li>
  );
};

/** One car under an event header: its listed rate, the quote for those dates, and the quote's actions. */
const QuoteRow = ({ r, e, place, money, canApply, overrides, busy, onEdit, onCopy, onApplyQuote, onRevert }: {
  r: PriceRecommendation; e: EventRate; place?: string; money: (n: number) => string; canApply: boolean;
  overrides: RateOverride[]; busy: string | null;
  onEdit: () => void; onCopy: (t: string) => void; onApplyQuote: () => void; onRevert: (id: string) => void;
}) => {
  const { applied, manual, stale } = quoteState(overrides, e);
  const key = `${r.vehicleId}|${e.from}`;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5">
      <div className="min-w-0 flex-1 basis-56">
        <div className="truncate text-sm font-medium">{r.name}</div>
        <div className="text-xs text-muted-foreground tabular-nums">
          {place ? `${place} · ` : ""}Listed {money(r.currentRate)} · quote <span className="font-semibold text-foreground">{money(e.rate)}</span>/day (+{e.premiumPct}%)
        </div>
        {applied && !stale && <div className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-success-text"><Check className="h-3 w-3" aria-hidden="true" />Applied</div>}
        {stale && <div className="mt-0.5 text-xs text-warning-text">Applied at {money(Number(applied!.daily_rate))}; the quote has moved</div>}
        {manual && <div className="mt-0.5 text-xs text-muted-foreground">You set {money(Number(manual.daily_rate))} by hand for these dates, which takes priority.</div>}
      </div>
      <div className="-ml-2 flex shrink-0 items-center gap-1 sm:ml-0">
        {canApply && applied && (
          <Button size="sm" variant="ghost" className="h-10 px-2 text-xs lg:h-8" disabled={busy === applied.id} onClick={() => onRevert(applied.id)} aria-label={`Revert the date rate on ${r.name}`}><Undo2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />Revert</Button>
        )}
        {canApply && (!applied || stale) && !manual && (
          <Button size="sm" variant="outline" className="h-10 px-2.5 text-xs lg:h-8" disabled={busy === key} onClick={onApplyQuote} aria-label={`${stale ? "Update the quote" : "Apply the quote"} on ${r.name}`}>{stale ? "Update" : "Apply quote"}</Button>
        )}
        <Button size="sm" variant="ghost" className="h-10 w-10 px-0 lg:h-8 lg:w-8" onClick={() => onCopy(`${r.name}, ${formatDayRange(e.from, e.to)}: ${money(e.rate)}/day`)} aria-label={`Copy the quote for ${r.name}`}><Copy className="h-3.5 w-3.5" aria-hidden="true" /></Button>
        <Button size="sm" variant="ghost" className="h-10 w-10 px-0 lg:h-8 lg:w-8" onClick={onEdit} aria-label={`Edit the rate of ${r.name}`}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /></Button>
      </div>
    </li>
  );
};

export default PricingEngineCard;
