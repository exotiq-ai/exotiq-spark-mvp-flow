import { useState } from "react";
import { ChevronDown, Tag, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { BaseChangeOutcome, DateRateOutcome, OutcomeReport } from "@/lib/motoriq/types";
import { cn } from "@/lib/utils";

interface Props {
  outcomes: OutcomeReport;
}

const VERDICT: Record<DateRateOutcome["verdict"] | BaseChangeOutcome["verdict"], { label: string; tone: string }> = {
  held: { label: "Demand held", tone: "border-success/40 text-success-text" },
  softer: { label: "Softer than similar cars", tone: "border-warning/40 text-warning-text" },
  unclear: { label: "No clear difference", tone: "text-muted-foreground" },
  "more-bookings": { label: "More bookings than similar cars", tone: "border-success/40 text-success-text" },
  "fewer-bookings": { label: "Fewer bookings than similar cars", tone: "border-warning/40 text-warning-text" },
  similar: { label: "About the same as similar cars", tone: "text-muted-foreground" },
  "too-early": { label: "Too early to tell", tone: "text-muted-foreground" },
  "no-comparison": { label: "Not enough to tell", tone: "text-muted-foreground" },
};

const SHOWN = 5;

/**
 * "What your rate changes earned": the date rates and base-rate changes the tenant made, each measured against similar
 * cars (same type, same market, no change of their own). Evidence, not proof; every line says what it rests on.
 */
export const OutcomesCard = ({ outcomes }: Props) => {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  // Only what can be read is listed: date rates always, base-rate changes once they have a result or are still being
  // measured. Older changes with too little data to read are summed up in one line instead of crowding the screen.
  const unreadable = outcomes.baseChanges.filter((c) => c.verdict === "no-comparison").length;
  const items = [...outcomes.dateRates, ...outcomes.baseChanges.filter((c) => c.verdict !== "no-comparison")];
  if (items.length === 0 || !outcomes.headline) return null;
  const shown = all ? items : items.slice(0, SHOWN);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-xl border bg-card" aria-label="What your rate changes earned">
      <CollapsibleTrigger asChild>
        <button type="button" className="flex min-h-12 w-full items-start justify-between gap-3 px-4 py-3 text-left">
          <span className="min-w-0">
            <span className="block text-sm font-medium">What your rate changes earned</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{outcomes.headline}</span>
          </span>
          <ChevronDown className={cn("mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 px-4 pb-4">
        <ul className="divide-y divide-border/60 border-t border-border/60">
          {shown.map((x) => {
            const v = VERDICT[x.verdict];
            const Icon = x.kind === "date-rate" ? Tag : TrendingUp;
            return (
              <li key={x.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-medium"><Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />{x.kind === "date-rate" ? "Date rate" : "Base-rate change"}</span>
                  <Badge variant="outline" className={cn("text-xs font-normal", v.tone)}>{v.label}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{x.sentence}</p>
                {x.kind === "date-rate" && x.verdict !== "no-comparison" && x.controlCars > 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">Compared with {x.controlCars} similar {x.controlCars === 1 ? "car" : "cars"}. {x.confidence === "medium" ? "Medium" : "Low"} confidence.</p>
                )}
                {x.kind === "base-rate" && x.controlCars > 0 && x.verdict !== "too-early" && (
                  <p className="mt-1 text-xs text-muted-foreground">Compared with {x.controlCars} similar {x.controlCars === 1 ? "car" : "cars"}. {x.confidence === "medium" ? "Medium" : "Low"} confidence.</p>
                )}
              </li>
            );
          })}
        </ul>
        {unreadable > 0 && (
          <p className="text-xs text-muted-foreground">{unreadable} older base-rate {unreadable === 1 ? "change" : "changes"} had too few bookings or similar cars to read a result from.</p>
        )}
        {items.length > SHOWN && (
          <button type="button" className="min-h-10 text-xs font-medium text-primary-text hover:underline" onClick={() => setAll((s) => !s)}>
            {all ? "Show fewer" : `Show all ${items.length}`}
          </button>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">
          This is your own data, compared with similar cars. You chose which cars and dates to change, small samples are noisy, and a night that booked after you set a higher rate might also have booked at your base rate, so treat the extra revenue as an upper bound. I say "not enough to tell" rather than guess.
        </p>
      </CollapsibleContent>
    </Collapsible>
  );
};

export default OutcomesCard;
