import { ChevronRight, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDay } from "@/lib/statusLabels";
import type { Confidence, Insight, InsightAction, InsightKind } from "@/lib/motoriq/types";

// The kind of insight, as a word beside its confidence.
const KIND: Record<InsightKind, { label: string }> = {
  "price-action": { label: "Rates" },
  pace: { label: "Booking pace" },
  event: { label: "Event" },
  gap: { label: "Open days" },
  realization: { label: "Price accepted" },
  idle: { label: "Idle cars" },
  revenue: { label: "Booked revenue" },
  results: { label: "Your results" },
  data: { label: "About the data" },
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
  const actions = insight.actions.filter((a) => canApply || a.kind !== "apply-rates");
  const first = insight.provenance[0];

  return (
    // A flat row of the Overview's ranked list: no card, no icon disc. The kind is a word beside the confidence.
    <article className="py-4" aria-label={insight.headline}>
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
          // changes a rate gets a Gulf Blue edge so it still reads as the main thing to do on its row.
          <Button key={`${a.kind}-${i}`} size="sm" variant="outline" className={cn("min-h-10 lg:min-h-9", a.kind === "apply-rates" && "border-primary/50")} onClick={() => onAction(a)}>
            {a.kind === "apply-rates" && <TrendingUp className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />}
            {a.label}
          </Button>
        ))}
        <span className="ml-auto text-xs text-muted-foreground">
          {k.label} <span aria-hidden="true">·</span> {CONF[insight.confidence]}
        </span>
      </div>

      {first && (
        <details className="group mt-2 text-xs text-muted-foreground">
          <summary className="flex min-h-10 cursor-pointer select-none list-none items-center gap-1 py-1.5 hover:text-foreground lg:min-h-8 [&::-webkit-details-marker]:hidden">
            <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
            <span>Where this comes from: {first.source}{first.n ? ` (${first.n})` : ""}</span>
          </summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {insight.provenance.map((p, i) => (
              <li key={i}>{p.source}: {p.n} {p.n === 1 ? "record" : "records"}, as of {formatDay(p.asOf, p.asOf)}</li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
};

export default InsightCard;
