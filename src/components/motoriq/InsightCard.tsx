import { BarChart3, CalendarDays, ChevronRight, CircleHelp, DollarSign, Info, PackageOpen, Sparkles, TrendingDown, TrendingUp, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Confidence, Insight, InsightAction, InsightKind } from "@/lib/motoriq/types";

// The icon names the kind. Only the one kind you can act on at once (a rate change) is Gulf Blue; the rest are
// neutral, because an event or a booking pace is a topic, not a state.
const NEUTRAL = "bg-muted text-muted-foreground";
const KIND: Record<InsightKind, { icon: typeof Zap; tone: string; label: string }> = {
  "price-action": { icon: Zap, tone: "bg-primary/10 text-primary", label: "Rates" },
  pace: { icon: BarChart3, tone: NEUTRAL, label: "Booking pace" },
  event: { icon: CalendarDays, tone: NEUTRAL, label: "Event" },
  gap: { icon: PackageOpen, tone: NEUTRAL, label: "Open days" },
  realization: { icon: TrendingDown, tone: NEUTRAL, label: "Price accepted" },
  idle: { icon: CircleHelp, tone: NEUTRAL, label: "Idle cars" },
  revenue: { icon: DollarSign, tone: NEUTRAL, label: "Booked revenue" },
  results: { icon: Sparkles, tone: NEUTRAL, label: "Your results" },
  data: { icon: Info, tone: NEUTRAL, label: "About the data" },
};

const CONF: Record<Confidence, string> = {
  high: "High confidence",
  medium: "Medium confidence",
  low: "Low confidence",
};

interface Props {
  insight: Insight;
  onAction: (action: InsightAction) => void;
  /** show "apply" style actions (hidden for roles that cannot change rates) */
  canApply?: boolean;
}

export const InsightCard = ({ insight, onAction, canApply = true }: Props) => {
  const k = KIND[insight.kind];
  const Icon = k.icon;
  const actions = insight.actions.filter((a) => canApply || a.kind !== "apply-rates");
  const first = insight.provenance[0];

  return (
    <article className="rounded-xl border bg-card p-4" aria-label={insight.headline}>
      <div className="flex items-start gap-3">
        {/* The kind of insight is the icon (named for screen readers), not an uppercase line over the headline. */}
        <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", k.tone)} role="img" aria-label={k.label} title={k.label}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-base font-semibold leading-snug">{insight.headline}</h3>
          <p className="mt-1 break-words text-sm text-muted-foreground">{insight.body}</p>

          {insight.metrics.length > 0 && (
            <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
              {insight.metrics.map((m) => (
                <div key={m.label}>
                  <dt className="text-xs text-muted-foreground">{m.label}</dt>
                  <dd className="text-sm font-semibold tabular-nums">{m.value}</dd>
                </div>
              ))}
            </dl>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {actions.map((a, i) => (
              // Outline, every one: the page has one filled button ("Review all rate changes"). The action that
              // changes a rate gets a Gulf Blue edge so it still reads as the main thing to do on its card.
              <Button key={`${a.kind}-${i}`} size="sm" variant="outline" className={cn("min-h-10 lg:min-h-9", a.kind === "apply-rates" && "border-primary/50")} onClick={() => onAction(a)}>
                {a.kind === "apply-rates" && <TrendingUp className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />}
                {a.label}
              </Button>
            ))}
            <span className="ml-auto text-xs text-muted-foreground">{CONF[insight.confidence]}</span>
          </div>

          {first && (
            <details className="group mt-2 text-xs text-muted-foreground">
              <summary className="flex min-h-10 cursor-pointer select-none list-none items-center gap-1 py-1.5 hover:text-foreground lg:min-h-8 [&::-webkit-details-marker]:hidden">
                <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
                <span>Where this comes from: {first.source}{first.n ? ` (${first.n})` : ""}</span>
              </summary>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {insight.provenance.map((p, i) => (
                  <li key={i}>{p.source}: {p.n} {p.n === 1 ? "record" : "records"}, as of {p.asOf}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
    </article>
  );
};

export default InsightCard;
