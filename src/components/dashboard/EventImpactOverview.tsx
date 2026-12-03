import { useEffect, useMemo, useState, type ReactNode } from "react";
import { format } from "date-fns";
import {
  Briefcase, CalendarCheck, ChevronDown, ChevronRight, CircleDot, CircleHelp, ExternalLink, Gauge, MapPin, PartyPopper, ShieldCheck,
  Star, Trophy, Users, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  AUDIENCE_GROUPS,
  AUDIENCE_LABELS,
  EVIDENCE_HELP,
  EVIDENCE_LABELS,
  SEGMENT_KEYS,
  SEGMENT_LABELS,
  buildHeadline,
  compactNumber,
  datesCheckNote,
  dayAttendance,
  dayUplifts,
  eventTier,
  eventsOnDay,
  evidenceOf,
  explainImpact,
  formatAttendance,
  groupOf,
  maxUplift,
  pct,
  plainEventName,
  segmentRangesDiffer,
  windowPeaks,
  type Evidence,
  type ImpactEvent,
  type SegmentKey,
  type SegmentMap,
  upliftText,
} from "@/lib/eventImpact";
import type { EventHistory } from "@/hooks/useEventHistory";
import type { LiftResult } from "@/lib/eventLift";
import { formatDayRange } from "@/lib/statusLabels";
import { InlineList } from "@/components/common/InlineList";

interface DayInfo {
  /** yyyy-MM-dd */
  date: string;
  /** typical demand 0-100 from the owner's own booking weekdays (kept as a tooltip detail) */
  demand: number;
}

interface BookingFacts {
  yoyChange: number | null;
  momChange: number | null;
  avgBookingDuration: string;
}

interface Props {
  events: ImpactEvent[];
  segmentMultipliers: SegmentMap | null;
  days: DayInfo[];
  loading: boolean;
  facts: BookingFacts;
  history?: EventHistory;
}

/** A calendar day, not UTC midnight. */
const dayDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
const fmtDay = (iso: string, f = "EEE, MMM d") => format(dayDate(iso), f);
const fmtRange = (e: { date: string; endDate?: string }) =>
  !e.endDate || e.endDate === e.date ? fmtDay(e.date) : formatDayRange(e.date, e.endDate);
const signed = (n: number) => `${n >= 0 ? "+" : ""}${n}%`;

const GROUP_ICONS: Record<string, typeof Users> = {
  business: Briefcase,
  groups: PartyPopper,
  families: Users,
  auto: Gauge,
  gameday: Trophy,
  peak: Star,
};

const EVIDENCE_ICON: Record<Evidence, typeof ShieldCheck> = {
  curated: CalendarCheck,
  verified: ShieldCheck,
  listed: CircleDot,
  unconfirmed: CircleHelp,
};
const EVIDENCE_TONE: Record<Evidence, string> = {
  curated: "text-primary-text",
  verified: "text-success-text",
  listed: "text-muted-foreground",
  unconfirmed: "text-warning-text",
};

/**
 * One look for every car class. Each meter and pill is labelled with its class, so a hue per class added
 * nothing (and two of the four had become the same orange): the bar is Gulf Blue, the figure is plain text.
 */
const SEGMENT_STYLE: Record<SegmentKey, { bar: string; text: string }> = {
  exotic: { bar: "bg-primary", text: "text-foreground" },
  sports: { bar: "bg-primary", text: "text-foreground" },
  luxury: { bar: "bg-primary", text: "text-foreground" },
  suv: { bar: "bg-primary", text: "text-foreground" },
};

/** Effect of one event on a class: what pricing uses, or the potential for unconfirmed events. */
const effectFor = (e: ImpactEvent, k: SegmentKey) => {
  const ev = evidenceOf(e);
  const src = ev === "unconfirmed" ? e.potentialImpact ?? e.segmentImpact : e.segmentImpact;
  return pct(src?.[k]);
};
const strongest = (e: ImpactEvent): { key: SegmentKey; pct: number } | null => {
  let best: SegmentKey | null = null;
  let top = 0;
  for (const k of SEGMENT_KEYS) { const p = effectFor(e, k); if (p > top) { top = p; best = k; } }
  return best ? { key: best, pct: top } : null;
};

// ---------------------------------------------------------------------------
// Small parts
// ---------------------------------------------------------------------------

/**
 * How well an event is confirmed: its icon and word, always written out (an icon-only "Listed" circle on the
 * compact rows explained itself on hover only). A button that opens a popover, so tap and keyboard reach the
 * explanation too (round 5, opus-B R5-6). Plain coloured text, not a pill: the row's figures stay the loudest.
 */
const EvidenceBadge = ({ evidence, note }: { evidence: Evidence; note?: string | null }) => {
  const Icon = EVIDENCE_ICON[evidence];
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${EVIDENCE_LABELS[evidence]}: what this means`}
          className={cn(
            "link-hit inline-flex items-center gap-1 rounded-sm text-xs font-medium underline decoration-dotted underline-offset-4 hover:decoration-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            EVIDENCE_TONE[evidence],
          )}
        >
          <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
          {EVIDENCE_LABELS[evidence]}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto max-w-[260px] p-3" align="start">
        <p className="text-xs font-medium">{EVIDENCE_LABELS[evidence]}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{EVIDENCE_HELP[evidence]}</p>
        {note && <p className="mt-1 text-xs">{note}</p>}
      </PopoverContent>
    </Popover>
  );
};

const ATTENDANCE_NOTE = "Estimated from the venue, organizer or news pages. Not a ticket count.";

/**
 * "76K expected", or "up to 19.6K" when the number is the venue's capacity. What the figure is (an estimate,
 * or a capacity that turnout may not reach) opens on tap or keyboard, like the evidence word beside it; it was
 * a hover-only tooltip on a span (round 6, opus-B R6-5).
 */
const Attendance = ({ e, className }: { e: ImpactEvent; className?: string }) => {
  const n = e.attendance;
  if (!n || n <= 0) return null;
  const cap = e.attendanceBasis === "capacity";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${formatAttendance(e)}: what this number is`}
          className={cn(
            "link-hit inline-flex items-center gap-1 rounded-sm text-left tabular-nums underline decoration-dotted underline-offset-4 hover:decoration-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
        >
          <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
          {formatAttendance(e)}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto max-w-[260px] p-3" align="start">
        <p className="text-xs">
          {n.toLocaleString("en-US")}{" "}
          {cap ? "is the venue's capacity, approximate; actual turnout may be lower." : `attendees (estimate). ${ATTENDANCE_NOTE}`}
        </p>
      </PopoverContent>
    </Popover>
  );
};

/**
 * How much the window's events lift each vehicle class, as 5-point ranges: four figures on one line.
 * They used to sit over bars scaled to the +35% ceiling, so four classes at the ceiling drew four identical
 * full-width bars that said nothing the figures did not.
 */
const SegmentMeters = ({ segments }: { segments: SegmentMap | null }) => (
  <dl className="grid gap-x-6 gap-y-3 [grid-template-columns:repeat(auto-fit,minmax(120px,1fr))]">
    {SEGMENT_KEYS.map((k) => {
      const p = pct(segments?.[k]);
      return (
        <div key={k} className="min-w-0">
          <dd className={cn("m-0 whitespace-nowrap text-lg font-semibold leading-none tabular-nums", p > 0 ? "text-foreground" : "text-muted-foreground")}>
            {p > 0 ? upliftText(p) : "0%"}
          </dd>
          <dt className="mt-1 text-xs text-muted-foreground">{SEGMENT_LABELS[k]}</dt>
        </div>
      );
    })}
  </dl>
);

/** The house disclosure: a chevron that turns, never the browser's triangle (same as InsightCard). */
const DISCLOSURE = "flex min-h-10 cursor-pointer select-none list-none items-center gap-1 py-1.5 hover:text-foreground lg:min-h-8 [&::-webkit-details-marker]:hidden";
const DisclosureSummary = ({ children }: { children: ReactNode }) => (
  <summary className={DISCLOSURE}>
    <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
    <span>{children}</span>
  </summary>
);

/**
 * The other car groups an event lifts, as one muted line of plain figures under the row ("Also: Sports cars
 * +30–35% · Luxury +20–25%"). It was a cloud of four pills repeating the row's own top figure (round 5,
 * opus-B R5-11).
 */
const OtherGroups = ({ e }: { e: ImpactEvent }) => {
  const top = strongest(e);
  const others = SEGMENT_KEYS.filter((k) => k !== top?.key)
    .map((k) => ({ k, p: effectFor(e, k) }))
    .filter((x) => x.p > 0);
  if (others.length === 0) return null;
  return (
    <InlineList
      className="mt-1 text-xs text-muted-foreground tabular-nums"
      items={others.map(({ k, p }, i) => `${i === 0 ? "Also " : ""}${SEGMENT_LABELS[k]} ${upliftText(p)}`)}
    />
  );
};

const SourceLink = ({ e }: { e: ImpactEvent }) => {
  const url = e.sourceUrls?.[0];
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-10 items-center gap-0.5 px-1 text-xs text-muted-foreground hover:text-foreground lg:min-h-8"
      aria-label={`Source page for ${plainEventName(e.name)}`}
    >
      source <ExternalLink className="h-3 w-3" aria-hidden="true" />
    </a>
  );
};

const MajorCard = ({ e }: { e: ImpactEvent }) => {
  const top = strongest(e);
  const ev = evidenceOf(e);
  return (
    // A flat row in the "What is driving it" list (it was one bordered card per event in a three-column grid).
    <div className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="row-title break-words text-sm leading-tight">{plainEventName(e.name)}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            <span>{fmtRange(e)}</span>
            {e.venue && (
              <span className="inline-flex min-w-0 items-center gap-0.5">
                <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{e.venue}</span>
              </span>
            )}
            {e.audience && <span>{AUDIENCE_LABELS[e.audience] ?? e.audience}</span>}
            {/* How well it is confirmed, and where from: on the date line, as words, not a pill row. */}
            <EvidenceBadge evidence={ev} note={datesCheckNote(e)} />
            <SourceLink e={e} />
          </div>
          <Attendance e={e} className="mt-1.5 text-sm font-semibold text-foreground" />
        </div>
        {top && (
          <div className="shrink-0 text-right">
            <div className={cn("text-xl font-bold leading-none tabular-nums", ev === "unconfirmed" ? "text-muted-foreground" : SEGMENT_STYLE[top.key].text)}>
              {upliftText(top.pct)}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">{SEGMENT_LABELS[top.key]}{ev === "unconfirmed" ? " if confirmed" : ""}</div>
          </div>
        )}
      </div>
      <OtherGroups e={e} />
      {top && (
        <details className="group mt-1 text-xs text-muted-foreground">
          <DisclosureSummary>How is this calculated?</DisclosureSummary>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {explainImpact(e, top.key).map((line, i) => <li key={i}>{line}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
};

const NotableRow = ({ e }: { e: ImpactEvent }) => {
  const top = strongest(e);
  const ev = evidenceOf(e);
  return (
    <div className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div className="min-w-0">
        <p className="row-title line-clamp-2 break-words text-sm sm:truncate">{plainEventName(e.name)}</p>
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <InlineList className="min-w-0 sm:truncate" items={[fmtRange(e), e.venue]} />
          <EvidenceBadge evidence={ev} note={datesCheckNote(e)} />
        </div>
      </div>
      {/* The figures as plain text: the crowd, then the strongest effect (it was a tinted pill). */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
        <Attendance e={e} className="text-muted-foreground" />
        {top && (
          <span className={cn("font-medium tabular-nums", ev === "unconfirmed" ? "text-muted-foreground" : "text-foreground")}>
            {SEGMENT_LABELS[top.key]} {ev === "unconfirmed" ? "if confirmed " : ""}{upliftText(top.pct)}
          </span>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Your results: what happened last time, measured on the tenant's own bookings
// ---------------------------------------------------------------------------

const VERDICT_LABEL: Record<LiftResult["verdict"], { text: string; cls: string }> = {
  "clear-lift": { text: "Clear lift", cls: "bg-success/15 text-success-text" },
  "no-clear-lift": { text: "No clear lift", cls: "bg-muted text-muted-foreground" },
  lower: { text: "Lower than usual", cls: "bg-destructive/10 text-destructive-text" },
  "not-enough-data": { text: "Not enough bookings yet", cls: "border border-dashed text-muted-foreground" },
};

const est = (e: { pct: number; lo: number; hi: number } | null) =>
  e ? `${signed(Math.round(e.pct))} (${Math.round(e.lo)} to ${Math.round(e.hi)})` : "n/a";

const YourResults = ({ history }: { history?: EventHistory }) => {
  const [open, setOpen] = useState(false);
  if (!history || history.status === "idle") return null;

  const measurable = history.results.filter((r) => r.verdict !== "not-enough-data");
  const ordered = [...history.results].sort((a, b) => Number(a.verdict === "not-enough-data") - Number(b.verdict === "not-enough-data") || b.end.localeCompare(a.end));
  const shown = open ? ordered : ordered.slice(0, 3);

  let body: JSX.Element;
  if (history.status === "loading") {
    body = <div className="h-12 animate-pulse rounded-lg bg-muted/20" />;
  } else if (history.status === "no-fleet") {
    body = <p className="text-sm text-muted-foreground">Add cars located in this market and their bookings will be measured around each event.</p>;
  } else if (history.status === "no-bookings") {
    body = <p className="text-sm text-muted-foreground">No bookings yet for your cars in this market. Once you have a few weeks of bookings, this shows how each event actually moved your rates and demand.</p>;
  } else if (history.status === "error") {
    body = <p className="text-sm text-muted-foreground">Could not load past events right now.</p>;
  } else if (history.results.length === 0) {
    body = <p className="text-sm text-muted-foreground">No past events with enough cars in a class to measure yet (needs 3 or more cars of a type).</p>;
  } else {
    body = (
      <div className="divide-y divide-border/60">
        <p className="pb-2 text-xs text-muted-foreground">
          {measurable.length > 0
            ? `${measurable.length} of ${history.results.length} past event results have enough bookings to read.`
            : "No past event has enough bookings yet to read a result. Small fleets give wide ranges, so we say so."}
        </p>
        {shown.map((r) => {
          const v = VERDICT_LABEL[r.verdict];
          return (
            <div key={`${r.event}-${r.start}-${r.segment}`} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="row-title text-sm leading-tight">{r.event}</p>
                  <InlineList
                    className="text-xs text-muted-foreground"
                    items={[
                      `Last held ${fmtRange({ date: r.start, endDate: r.end })}`,
                      SEGMENT_LABELS[r.segment],
                      `${r.vehicles} cars`,
                      `${r.bookingsInWindow} bookings around it`,
                    ]}
                  />
                </div>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", v.cls)}>{v.text}</span>
              </div>
              {r.verdict !== "not-enough-data" && (
                <div className="mt-2 grid gap-x-4 gap-y-1 text-xs [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
                  <div><span className="text-muted-foreground">Rates charged </span><span className="font-medium tabular-nums">{est(r.rate)}</span></div>
                  <div><span className="text-muted-foreground">Bookings started </span><span className="font-medium tabular-nums">{est(r.demand)}</span></div>
                  {r.predictedPct != null && <div><span className="text-muted-foreground">Model said </span><span className="font-medium tabular-nums">+{r.predictedPct}%</span></div>}
                </div>
              )}
            </div>
          );
        })}
        {ordered.length > 3 && (
          <Button variant="ghost" size="sm" className="h-10 w-full gap-1 text-xs lg:h-9" onClick={() => setOpen((v) => !v)}>
            {open ? "Show fewer" : `Show all ${ordered.length}`}
            <ChevronDown className={cn("h-3 w-3 transition-transform", open && "rotate-180")} aria-hidden="true" />
          </Button>
        )}
        <details className="group text-xs text-muted-foreground">
          <DisclosureSummary>How this is measured</DisclosureSummary>
          <p className="mt-1">
            For each past event we compare your bookings during it with your bookings in the 28 days before and after (leaving out other events). Rates are compared to what each car normally charges, so a mix of cheap and expensive cars does not distort it. The brackets are a 90% range: we only say "clear lift" when the whole range is above zero, and we need at least 3 cars of a type and 8 bookings around the event.
          </p>
        </details>
      </div>
    );
  }

  return (
    <section aria-labelledby="forecast-your-results">
      <h2 id="forecast-your-results" className="mb-2 text-sm font-semibold">Your results, last time</h2>
      {body}
    </section>
  );
};

// ---------------------------------------------------------------------------
// The overview
// ---------------------------------------------------------------------------

export const EventImpactOverview = ({ events: allEvents, segmentMultipliers: serverSegments, days, loading, facts, history }: Props) => {
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [showAllNotable, setShowAllNotable] = useState(false);
  const [showRoutine, setShowRoutine] = useState(false);
  const [showUnconfirmed, setShowUnconfirmed] = useState(false);
  const [confirmedOnly, setConfirmedOnly] = useState(false);
  // Audience filter: empty = everyone.
  const [activeGroups, setActiveGroups] = useState<string[]>([]);

  const evidenceCounts = useMemo(() => {
    const c: Record<Evidence, number> = { curated: 0, verified: 0, listed: 0, unconfirmed: 0 };
    for (const e of allEvents) c[evidenceOf(e)]++;
    return c;
  }, [allEvents]);

  const groupCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const e of allEvents) { const g = groupOf(e); if (g) c[g] = (c[g] ?? 0) + 1; }
    return c;
  }, [allEvents]);

  const events = useMemo(() => {
    let list = allEvents;
    if (confirmedOnly) list = list.filter((e) => { const ev = evidenceOf(e); return ev === "curated" || ev === "verified"; });
    if (activeGroups.length) list = list.filter((e) => { const g = groupOf(e); return g !== null && activeGroups.includes(g); });
    return list;
  }, [allEvents, activeGroups, confirmedOnly]);

  const toggleGroup = (id: string) => {
    setSelectedDay(null);
    setActiveGroups((cur) => (cur.includes(id) ? cur.filter((g) => g !== id) : [...cur, id]));
  };

  // Meters use the same rule pricing uses (confirmed weights, caps); the server's numbers are the fallback.
  const segmentMultipliers: SegmentMap | null = useMemo(() => {
    if (!events.some((e) => e.segmentImpact)) return serverSegments;
    const peaks = windowPeaks(events, days.map((d) => d.date));
    return { exotic: 1 + peaks.exotic, sports: 1 + peaks.sports, luxury: 1 + peaks.luxury, suv: 1 + peaks.suv };
  }, [events, days, serverSegments]);
  const totalAttendance = useMemo(() => events.reduce((n, e) => n + (e.attendance || 0), 0), [events]);

  const timeline = useMemo(
    () =>
      days.map((d) => {
        const u = dayUplifts(events, d.date);
        return { ...d, uplifts: u, peak: maxUplift(u), events: eventsOnDay(events, d.date), people: dayAttendance(events, d.date) };
      }),
    [days, events],
  );

  const peakDay = useMemo(() => {
    const best = timeline.reduce((b, d) => (d.peak > b.peak ? d : b), timeline[0]);
    return best && best.peak > 0 ? best : null;
  }, [timeline]);

  const headline = buildHeadline(segmentMultipliers, events, peakDay ? fmtDay(peakDay.date) : null);

  const scoped = selectedDay ? eventsOnDay(events, selectedDay) : events;
  const byDate = (a: ImpactEvent, b: ImpactEvent) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name);
  const trusted = scoped.filter((e) => evidenceOf(e) !== "unconfirmed");
  const unconfirmed = scoped.filter((e) => evidenceOf(e) === "unconfirmed").sort(byDate);
  const major = trusted.filter((e) => eventTier(e) === "major").sort(byDate);
  const notable = trusted.filter((e) => eventTier(e) === "notable").sort(byDate);
  const routine = trusted.filter((e) => eventTier(e) === "routine").sort(byDate);
  const notableShown = showAllNotable ? notable : notable.slice(0, 6);

  const today = format(new Date(), "yyyy-MM-dd");
  // "Scroll" is said only when the day row really is wider than its box (15 days fit on a desktop).
  // A callback ref: the row mounts only after loading, so a plain ref was still empty when the effect ran and
  // the phone hint never learned that the row scrolls (round 3, F49).
  const [timelineEl, setTimelineEl] = useState<HTMLDivElement | null>(null);
  const [timelineScrolls, setTimelineScrolls] = useState(false);
  useEffect(() => {
    const box = timelineEl;
    if (!box) return;
    const measure = () => setTimelineScrolls(box.scrollWidth > box.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [timelineEl, timeline.length]);

  if (loading && allEvents.length === 0) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="h-24 animate-pulse rounded-xl bg-muted/30" />
        <div className="h-16 animate-pulse rounded-xl bg-muted/20" />
        <div className="h-40 animate-pulse rounded-xl bg-muted/20" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Rate outlook */}
      <div className="rounded-xl border bg-card p-4">
        <p className="text-base font-semibold leading-snug sm:text-lg">{headline.text}</p>
        {headline.detail && <p className="mt-0.5 text-sm text-muted-foreground">{headline.detail}</p>}
        <div className="mt-4">
          {/* The four figures only when they differ: four times "+35–40%" under a headline that says it once
              added nothing (round 4, R4-8). */}
          {segmentRangesDiffer(segmentMultipliers) && <SegmentMeters segments={segmentMultipliers} />}
          {/* A disclosure, not a tooltip: a tooltip never opens on a phone or tablet. */}
          <details className="group mt-2 text-xs text-muted-foreground">
            <DisclosureSummary>Modeled ranges: event size, who attends, how long, how well confirmed</DisclosureSummary>
            <p className="mt-1 max-w-prose">
              These premiums are modeled and capped at +35%. They are not yet calibrated on your results (see "Your results" below). Verified and curated events count in full, listed events at half, unconfirmed events not at all.
            </p>
          </details>
        </div>
        {/* Attendance as plain sentences: a "483K" hero figure made an estimate look like the headline. */}
        {totalAttendance > 0 && (
        <div className="mt-3 space-y-0.5 border-t border-border/60 pt-3 text-sm text-muted-foreground">
          <p>
            About <span className="font-medium tabular-nums text-foreground">{compactNumber(totalAttendance)}</span> people expected across{" "}
            <span className="tabular-nums">{events.length}</span> {events.length === 1 ? "event" : "events"} (estimate).
          </p>
          {events.some((e) => e.attendance > 0) && (() => {
            const biggest = [...events].sort((a, b) => b.attendance - a.attendance)[0];
            return (
              <p className="[overflow-wrap:anywhere]">
                Biggest draw: <span className="font-medium text-foreground">{plainEventName(biggest.name)}</span>,{" "}
                <span className="tabular-nums">{formatAttendance(biggest)}</span>, {fmtRange(biggest)}
              </p>
            );
          })()}
        </div>
        )}
      </div>

      {/* How sure are we */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y border-border/60 py-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {(["curated", "verified", "listed", "unconfirmed"] as Evidence[]).map((k) => {
            const Icon = EVIDENCE_ICON[k];
            return evidenceCounts[k] > 0 ? (
              <span key={k} className={cn("inline-flex items-center gap-1", EVIDENCE_TONE[k])}>
                <Icon className="h-3.5 w-3.5" />
                <span className="tabular-nums font-medium">{evidenceCounts[k]}</span> {EVIDENCE_LABELS[k].toLowerCase()}
              </span>
            ) : null;
          })}
        </div>
        {/* The shared switch, as on the Calendar's "Occupancy"; the label is a 40 px target for it. */}
        <div className="flex items-center gap-2">
          <Switch
            id="forecast-confirmed-only"
            checked={confirmedOnly}
            onCheckedChange={(on) => { setConfirmedOnly(on); setSelectedDay(null); }}
          />
          <Label htmlFor="forecast-confirmed-only" className="inline-flex min-h-10 cursor-pointer items-center text-xs font-normal text-muted-foreground">
            Confirmed only
          </Label>
        </div>
      </div>

      {/* Who is coming: audience filter */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Who is coming to town</h2>
          {activeGroups.length > 0 && (
            <Button variant="ghost" size="sm" className="h-10 gap-1 px-2 text-xs lg:h-8" onClick={() => { setActiveGroups([]); setSelectedDay(null); }}>
              <X className="h-3 w-3" aria-hidden="true" /> Everyone
            </Button>
          )}
        </div>
        <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
          {AUDIENCE_GROUPS.map((g) => {
            const count = groupCounts[g.id] ?? 0;
            if (count === 0) return null;
            const Icon = GROUP_ICONS[g.id] ?? Users;
            const on = activeGroups.includes(g.id);
            return (
              <TooltipProvider key={g.id} delayDuration={150}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={() => toggleGroup(g.id)}
                      aria-pressed={on}
                      className={cn(
                        "inline-flex min-h-10 shrink-0 snap-start items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                        on ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {g.label}
                      <span className="rounded-full bg-muted/60 px-1.5 text-xs tabular-nums">{count}</span>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-[240px]"><p className="text-xs">{g.hint}</p></TooltipContent>
                </Tooltip>
              </TooltipProvider>
            );
          })}
        </div>
      </div>

      {/* Timeline */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Day by day</h2>
          <span className="text-xs text-muted-foreground">{selectedDay ? "Showing one day" : timelineScrolls ? "Scroll, then pick a day" : "Pick a day to see what is on"}</span>
        </div>
        <div ref={setTimelineEl} className="-mx-1 overflow-x-auto px-1 pb-1">
          <div
            className="grid items-end gap-1"
            style={{
              // Each day is at least 40 px wide: a touch target, not a 32 px sliver beside its neighbour.
              gridTemplateColumns: `repeat(${timeline.length}, minmax(40px, 1fr))`,
              minWidth: `${timeline.length * 44}px`,
            }}
          >
            {timeline.map((d) => {
              const height = d.peak > 0 ? Math.max(14, Math.min(100, (d.peak / 0.3) * 100)) : 0;
              const tone = d.peak >= 0.15 ? "bg-primary" : d.peak >= 0.07 ? "bg-primary/65" : "bg-primary/35";
              const date = dayDate(d.date);
              const weekend = date.getDay() === 0 || date.getDay() === 6;
              const selected = selectedDay === d.date;
              const unpriced = d.peak === 0 && d.events.length > 0;
              return (
                <TooltipProvider key={d.date} delayDuration={80}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => setSelectedDay(selected ? null : d.date)}
                        aria-pressed={selected}
                        aria-label={`${fmtDay(d.date)}: ${d.events.length} events`}
                        className={cn(
                          "group flex min-h-[88px] min-w-10 flex-col items-center gap-1 rounded-md px-0.5 pb-1.5 pt-0.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary",
                          selected ? "bg-primary/10" : "hover:bg-muted/60",
                        )}
                      >
                        <div className="flex h-14 w-full items-end justify-center">
                          {d.peak > 0 ? (
                            <div className={cn("w-full max-w-[22px] rounded-t-md transition-all", tone)} style={{ height: `${height}%` }} />
                          ) : (
                            <div className={cn("w-full max-w-[22px] rounded-full", unpriced ? "h-1.5 bg-muted-foreground/40" : "h-0.5 bg-muted/60")} />
                          )}
                        </div>
                        <span className={cn("text-xs leading-none tabular-nums", d.date === today ? "font-semibold text-primary-text" : weekend ? "text-foreground/80" : "text-muted-foreground")}>
                          {format(date, "d")}
                        </span>
                        <span className="text-xs leading-none text-muted-foreground">{format(date, "EEEEE")}</span>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs">
                      <p className="text-sm font-medium">{fmtDay(d.date)}</p>
                      {d.events.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No events</p>
                      ) : (
                        <ul className="mt-1 space-y-0.5">
                          {d.events.slice(0, 4).map((e) => (
                            <li key={e.id} className="truncate text-xs text-muted-foreground">• {plainEventName(e.name)}{evidenceOf(e) === "unconfirmed" ? " (unconfirmed)" : ""}</li>
                          ))}
                          {d.events.length > 4 && <li className="text-xs text-muted-foreground">+{d.events.length - 4} more</li>}
                        </ul>
                      )}
                      {d.peak > 0 && (
                        <p className="mt-1 text-xs">
                          {SEGMENT_KEYS.filter((k) => d.uplifts[k] > 0.005).map((k) => `${SEGMENT_LABELS[k]} ${upliftText(Math.round(d.uplifts[k] * 100))}`).join(" · ")}
                        </p>
                      )}
                      {d.people > 0 && <p className="mt-1 text-xs">About {compactNumber(d.people)} people at events (estimate)</p>}
                      <p className="mt-1 text-xs text-muted-foreground">Typical weekday demand {d.demand}%</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              );
            })}
          </div>
        </div>
      </div>

      {/* What is driving it */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{selectedDay ? `On ${fmtDay(selectedDay)}` : "What is driving it"}</h2>
          {selectedDay && (
            <Button variant="ghost" size="sm" className="h-10 gap-1 px-2 text-xs lg:h-8" onClick={() => setSelectedDay(null)}>
              <X className="h-3 w-3" aria-hidden="true" /> All days
            </Button>
          )}
        </div>

        {scoped.length === 0 && (
          <div className="text-sm text-muted-foreground">
            {selectedDay ? "Nothing on this day." : confirmedOnly ? "No curated or verified events in this window. Turn off \"Confirmed only\" to see the rest." : "No events found for this market and window."}
          </div>
        )}

        {/* A flat list of the major events by date: one hairline row each (it was a grid of bordered cards). */}
        {major.length > 0 && (
          <ul className="divide-y divide-border/60 border-y border-border/60">
            {major.map((e) => <li key={e.id}><MajorCard e={e} /></li>)}
          </ul>
        )}

        {notable.length > 0 && (
          <div>
            <div className="flex items-baseline gap-2 pb-1 pt-1.5">
              <h3 className="text-sm font-medium">Notable events</h3>
              <span className="text-sm text-muted-foreground tabular-nums">{notable.length}</span>
            </div>
            <ul className="divide-y divide-border/60 border-t border-border/60">
              {notableShown.map((e) => <li key={e.id}><NotableRow e={e} /></li>)}
            </ul>
            {notable.length > 6 && (
              <Button variant="ghost" size="sm" className="mt-1 h-10 w-full gap-1 text-xs lg:h-9" aria-expanded={showAllNotable} onClick={() => setShowAllNotable((v) => !v)}>
                {showAllNotable ? "Show fewer" : `Show all ${notable.length}`}
                <ChevronDown className={cn("h-3 w-3 transition-transform", showAllNotable && "rotate-180")} aria-hidden="true" />
              </Button>
            )}
          </div>
        )}

        {routine.length > 0 && (
          <div className="border-t border-border/60">
            <Button variant="ghost" size="sm" className="h-10 w-full justify-between px-0 text-left text-xs text-muted-foreground hover:bg-transparent" aria-expanded={showRoutine} onClick={() => setShowRoutine((v) => !v)}>
              <span>Routine events <span className="tabular-nums">({routine.length})</span> <span className="hidden sm:inline">regular games, ordinary concerts; small effect</span></span>
              <ChevronDown className={cn("h-3 w-3 shrink-0 transition-transform", showRoutine && "rotate-180")} aria-hidden="true" />
            </Button>
            {showRoutine && (
              <ul className="divide-y divide-border/60">{routine.map((e) => <li key={e.id}><NotableRow e={e} /></li>)}</ul>
            )}
          </div>
        )}

        {unconfirmed.length > 0 && !confirmedOnly && (
          <div className="border-t border-border/60">
            <Button variant="ghost" size="sm" className="h-10 w-full justify-between px-0 text-left text-xs text-muted-foreground hover:bg-transparent" aria-expanded={showUnconfirmed} onClick={() => setShowUnconfirmed((v) => !v)}>
              <span>Unconfirmed <span className="tabular-nums">({unconfirmed.length})</span> <span className="hidden sm:inline">shown for context, never used for pricing</span></span>
              <ChevronDown className={cn("h-3 w-3 shrink-0 transition-transform", showUnconfirmed && "rotate-180")} aria-hidden="true" />
            </Button>
            {showUnconfirmed && (
              <ul className="divide-y divide-border/60">{unconfirmed.map((e) => <li key={e.id}><NotableRow e={e} /></li>)}</ul>
            )}
          </div>
        )}
      </div>

      <YourResults history={history} />

      {/* Booking facts, kept small */}
      <div className="flex flex-wrap gap-x-6 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
        <span>
          Revenue vs last year{" "}
          <strong className={cn("tabular-nums", facts.yoyChange !== null && facts.yoyChange < 0 ? "text-destructive-text" : "text-foreground")}>
            {facts.yoyChange !== null ? signed(facts.yoyChange) : "--"}
          </strong>
        </span>
        <span>
          vs last month{" "}
          <strong className={cn("tabular-nums", facts.momChange !== null && facts.momChange < 0 ? "text-destructive-text" : "text-foreground")}>
            {facts.momChange !== null ? signed(facts.momChange) : "--"}
          </strong>
        </span>
        <span>Average booking <strong className="tabular-nums text-foreground">{facts.avgBookingDuration}</strong></span>
      </div>
    </div>
  );
};

export default EventImpactOverview;
