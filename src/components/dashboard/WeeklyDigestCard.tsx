import { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import {
  ChevronRight,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { cn, formatCurrency } from "@/lib/utils";
import { describeFunctionError } from "@/lib/functionError";
import { isDigestStale } from "@/lib/dashboardDigest";
import { digestDateRange, digestHeading } from "@/lib/dashboardDigestHeading";
import { digestCompletedLabel } from "@/lib/dashboardHome";
import { digestAdviceText } from "@/lib/digestAdvice";
import { KpiMoney, KpiRail, type KpiRailItem } from "@/components/common/KpiRail";
import { DeltaChip } from "./widgets/DeltaChip";

/** What the figures are based on, in the operator's words (it used to print table names). */
const DIGEST_BASIS =
  "Based on your bookings and vehicles. Revenue counts only the rental days that fall inside the week shown.";

interface DigestData {
  id: string;
  week_start: string;
  summary_json: {
    weekInReview: {
      revenue: number;
      revenueChange: number;
      bookingsCompleted: number;
      newBookings: number;
      topVehicle: { name: string; revenue: number };
      utilizationChange: { from: number; to: number };
    };
    nextWeekOutlook: {
      events: Array<{ name: string; date: string; impact: string }>;
      demandSurge: number;
      vehiclesRecommended: number;
    };
    topAction: string;
    generatedAt: string;
    data_sources?: string[];
    coverage?: {
      week_start?: string;
      week_end?: string;
      vehicles_counted?: number;
      bookings_counted?: number;
      city_resolved?: string | null;
    };
  };
  created_at: string;
}

interface WeeklyDigestCardProps {
  /** Passed by the brief; the digest itself is built on the server, so neither is read here. */
  bookings: unknown[];
  vehicles: unknown[];
  /** "card" = full digest card (week view); "strip" = single-row glance (today view) */
  variant?: "card" | "strip";
  /** Extra classes for the strip's row (Home puts it on a card: no rule above, the card's inset). */
  stripClassName?: string;
  onExpand?: () => void;
}

export const WeeklyDigestCard = ({
  bookings,
  vehicles,
  variant = "card",
  onExpand,
  stripClassName,
}: WeeklyDigestCardProps) => {
  const { user } = useAuth();
  const [digest, setDigest] = useState<DigestData | null>(null);
  const [showFullDigest, setShowFullDigest] = useState(false);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    const loadDigest = async () => {
      if (!user) return;
      try {
        const { data, error } = await supabase
          .from("weekly_digests")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!error && data) {
          setDigest(data as unknown as DigestData);
        } else if (!error && !data) {
          // No digest yet for this team — kick off a silent first-mount generation
          // so the strip stops nagging the user with a manual "Summarize" prompt.
          setGenerating(true);
          try {
            const { data: gen } = await supabase.functions.invoke(
              "weekly-intelligence-digest",
              { body: { userId: user.id } },
            );
            if (gen?.digest) setDigest(gen.digest as DigestData);
          } catch {
            /* silent — user can still trigger via strip */
          } finally {
            setGenerating(false);
          }
        }
      } catch (err) {
        console.error("Failed to load digest:", err);
      }
    };
    loadDigest();
  }, [user]);

  const handleGenerateDigest = async () => {
    if (!user) return;
    setGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke(
        "weekly-intelligence-digest",
        { body: { userId: user.id } },
      );
      if (error) throw error;
      if (data?.digest) {
        setDigest(data.digest as DigestData);
        toast.success("Weekly digest generated");
      }
    } catch (err) {
      console.error("Failed to generate digest:", err);
      toast.error("Could not generate the weekly digest", {
        description: await describeFunctionError(err),
      });
    } finally {
      setGenerating(false);
    }
  };

  const summary = digest?.summary_json;
  const isNew =
    digest &&
    Date.now() - new Date(digest.created_at).getTime() < 24 * 60 * 60 * 1000;
  // A digest is kept until someone regenerates it, so it can be weeks old.
  const stale = digest
    ? isDigestStale(digest.week_start, digest.summary_json?.coverage?.week_end)
    : false;

  // ── STRIP VARIANT ────────────────────────────────────────────────────────
  // One-line week glance for the Today view footer. It always names the dates it covers, and an
  // old digest is not shown as the current week: the strip offers a fresh summary instead (the
  // old one is still on the "This Week" view, with its dates).
  if (variant === "strip") {
    if (!digest || !summary || stale) {
      return (
        <button
          type="button"
          onClick={handleGenerateDigest}
          disabled={generating}
          className={cn("w-full min-h-[44px] flex items-center justify-between gap-3 py-2.5 border-t border-border/50 text-xs text-muted-foreground hover:text-foreground transition-colors", stripClassName)}
        >
          <span className="flex items-center gap-2">
            {generating ? (
              <RefreshCw className="h-3 w-3 animate-spin" />
            ) : (
              <Sparkles className="h-3 w-3" />
            )}
            {generating ? "Summarizing this week…" : "Summarize this week"}
          </span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      );
    }
    const wir = summary.weekInReview;
    const handleClick = () => (onExpand ? onExpand() : setShowFullDigest(true));
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          className={cn("w-full min-h-[44px] flex items-center justify-between gap-3 py-2.5 border-t border-border/50 text-xs hover:bg-muted/30 transition-colors group", stripClassName)}
        >
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0 text-left text-muted-foreground">
            <span className="font-medium text-foreground whitespace-nowrap">
              {digestDateRange(digest.week_start, summary.coverage?.week_end) ?? "Last digest"}
            </span>
            <span className="tabular-nums text-foreground font-medium whitespace-nowrap">
              {formatCurrency(wir.revenue)}
            </span>
            {/* No separator dots: the row wraps on a phone, and a dot then starts a line by itself. */}
            <span className="tabular-nums whitespace-nowrap">
              {digestCompletedLabel(wir.bookingsCompleted)}
            </span>
            <span className="tabular-nums whitespace-nowrap">
              {wir.utilizationChange.to}% utilization
            </span>
            {wir.revenueChange !== 0 && (
              <DeltaChip delta={wir.revenueChange} unit="%" title="vs last week" />
            )}
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50 group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
        </button>
        {!onExpand && (
          <FullDigestDialog
            open={showFullDigest}
            onOpenChange={setShowFullDigest}
            digest={digest}
            generating={generating}
            onRegenerate={handleGenerateDigest}
          />
        )}
      </>
    );
  }

  // ── CARD VARIANT (Week mode) ─────────────────────────────────────────────
  if (!digest) {
    return (
      <Card className="p-4 border-border/60">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="section-title">No weekly digest yet</h2>
            <p className="text-xs text-muted-foreground">
              Revenue, bookings and utilization for the week, written up by Rari.
            </p>
          </div>
          <Button
            onClick={handleGenerateDigest}
            disabled={generating}
            size="sm"
            variant="outline"
            className="min-h-10 shrink-0 gap-2 lg:min-h-0"
          >
            {generating ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
            )}
            Summarize this week
          </Button>
        </div>
      </Card>
    );
  }

  const wir = summary!.weekInReview;
  // Under a tab called "This week" an old digest must not pass for the current week: it is headed
  // "Last digest: <its dates>" and says so, and the way to a current one is the visible button.
  const heading = digestHeading(digest.week_start, digest.summary_json.coverage?.week_end, stale);
  const advice = digestAdviceText(summary?.topAction, stale);
  const generatedAgo = formatDistanceToNow(new Date(digest.created_at), {
    addSuffix: true,
  });

  return (
    <>
      {/* A plain card with two real buttons. The whole card used to be the click target (a div
          with a button inside it), which a keyboard could not reach. */}
      <Card className="p-4 border-border/60">
        {/* Header: the dates on one line, when it was written on the next. Two lines by design at
            every width; as one wrapping row, the separator dot was left alone on a line on a phone. */}
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <div className="min-w-0">
            <h2 className="section-title flex flex-wrap items-center gap-x-2 gap-y-1 text-foreground">
              {heading}
              {isNew && (
                <Badge variant="success" className="px-1.5 py-0 h-5">
                  New
                </Badge>
              )}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Generated {generatedAgo}
              {stale ? ". These figures are from an earlier week, not this one." : ""}
            </p>
          </div>
          {stale ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleGenerateDigest}
              disabled={generating}
              className="min-h-10 shrink-0 gap-1.5 lg:min-h-0"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", generating && "animate-spin")} aria-hidden="true" />
              Summarize this week
            </Button>
          ) : (
            <button
              type="button"
              onClick={handleGenerateDigest}
              disabled={generating}
              className="flex-shrink-0 inline-flex items-center gap-1 min-h-[40px] px-2 -my-2 -mr-2 text-xs text-muted-foreground rounded-sm hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              <RefreshCw className={cn("h-3 w-3", generating && "animate-spin")} aria-hidden="true" />
              Regenerate
            </button>
          )}
        </div>

        <DigestFigures wir={wir} className="mt-4" />

        {/* The advice only: the generator's sentence also restated the week's revenue and dates, which
            are printed just above it. */}
        {advice && <p className="mt-4 text-sm leading-snug text-foreground max-w-[68ch]">{advice}</p>}

        {/* What the figures are based on, and the way into the full digest */}
        <div className="mt-3 pt-2 border-t border-border/40 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="text-xs text-muted-foreground">{DIGEST_BASIS}</p>
          <button
            type="button"
            onClick={() => setShowFullDigest(true)}
            className="inline-flex items-center gap-1 min-h-[40px] -my-1 text-xs font-medium text-primary-text hover:underline underline-offset-4 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Open full digest
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </Card>

      <FullDigestDialog
        open={showFullDigest}
        onOpenChange={setShowFullDigest}
        digest={digest}
        generating={generating}
        onRegenerate={handleGenerateDigest}
      />
    </>
  );
};

// ─── Figures ────────────────────────────────────────────────────────────────

type WeekInReview = DigestData["summary_json"]["weekInReview"];

/**
 * The week's figures, drawn with the shared summary row (it was a third hand-written copy of it).
 * Three numbers go in the rail. The top vehicle is a name, not a number, so it gets a line of its
 * own under the rail: in a rail cell it was truncated and ran straight into the figure beside it.
 */
const DigestFigures = ({ wir, className }: { wir: WeekInReview; className?: string }) => {
  const items: KpiRailItem[] = [
    {
      key: "revenue",
      label: "Revenue",
      // Whole unless the cell is too narrow, like every summary figure on Home.
      value: <KpiMoney amount={wir.revenue} />,
      hint:
        wir.revenueChange !== 0 ? (
          <span className="inline-flex items-center gap-1.5">
            <DeltaChip delta={wir.revenueChange} unit="%" title="vs the week before" />
            <span>vs the week before</span>
          </span>
        ) : undefined,
    },
    {
      // Bookings returned in the week; revenue counts every rental day in it, so "Bookings 0" beside
      // the revenue read as a contradiction.
      key: "bookings",
      label: "Completed bookings",
      value: wir.bookingsCompleted.toLocaleString(),
      hint: `${wir.newBookings.toLocaleString()} new`,
    },
    {
      key: "utilization",
      label: "Utilization",
      value: `${wir.utilizationChange.to}%`,
      hint: `from ${wir.utilizationChange.from}%`,
    },
  ];

  return (
    <div className={className}>
      <KpiRail label="The week's figures" items={items} />
      {wir.topVehicle?.name && (
        <p className="mt-3 border-t border-border/40 pt-3 text-sm text-foreground">
          <span className="text-muted-foreground">Top vehicle </span>
          <span className="font-medium">{wir.topVehicle.name}</span>
          <span className="whitespace-nowrap tabular-nums text-muted-foreground">
            {" "}
            {formatCurrency(wir.topVehicle.revenue)}
          </span>
        </p>
      )}
    </div>
  );
};

// ─── Full digest dialog ─────────────────────────────────────────────────────

const FullDigestDialog = ({
  open,
  onOpenChange,
  digest,
  generating,
  onRegenerate,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  digest: DigestData;
  generating: boolean;
  onRegenerate: () => void;
}) => {
  const summary = digest.summary_json;
  if (!summary) return null;
  const wir = summary.weekInReview;
  const weekEnd = summary.coverage?.week_end;
  const stale = isDigestStale(digest.week_start, weekEnd);
  const headerLine = digestHeading(digest.week_start, weekEnd, stale);
  const advice = digestAdviceText(summary.topAction, stale);

  const impactLetter = (impact: string) =>
    impact === "high" ? "H" : impact === "medium" ? "M" : "L";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px] max-h-[82vh]">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">
            {headerLine}
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            Generated {format(new Date(digest.created_at), "MMM d, yyyy · h:mm a")}. {DIGEST_BASIS}
          </p>
        </DialogHeader>

        {/* No inner scroll box: the dialog itself scrolls (max-h + overflow-y-auto in ui/dialog), so a
            long digest grows and scrolls with it, never clipped. */}
        <div>
          <div className="space-y-5 py-1">
            <DigestFigures wir={wir} />

            {/* The advice only; the figure it restated is in the row above. */}
            {advice && <p className="text-sm leading-snug text-foreground max-w-[68ch]">{advice}</p>}

            <Separator />

            {/* Outlook */}
            <div>
              <h3 className="text-sm font-semibold text-foreground mb-2">
                {stale ? "The week after" : "Next week"}
              </h3>
              {summary.nextWeekOutlook.events.length > 0 ? (
                <ul className="divide-y divide-border/40">
                  {summary.nextWeekOutlook.events.map((event, i) => (
                    <li
                      key={i}
                      className="flex items-center gap-3 py-1.5 min-h-[28px] text-sm"
                    >
                      <span className="tabular-nums text-muted-foreground w-20 flex-shrink-0">
                        {event.date}
                      </span>
                      <span className="flex-1 truncate text-foreground">
                        {event.name}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-semibold",
                          event.impact === "high"
                            ? "bg-warning/20 text-warning-text"
                            : event.impact === "medium"
                              ? "bg-muted text-foreground"
                              : "bg-muted/60 text-muted-foreground",
                        )}
                        title={`${event.impact} impact`}
                      >
                        {impactLetter(event.impact)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No major events found for {stale ? "the week after" : "next week"}.
                </p>
              )}
              {(summary.nextWeekOutlook.demandSurge > 0 ||
                summary.nextWeekOutlook.vehiclesRecommended > 0) && (
                <div className="mt-2 flex items-center gap-4 text-xs text-muted-foreground tabular-nums">
                  {summary.nextWeekOutlook.demandSurge > 0 && (
                    <span className="text-success-text">
                      +{summary.nextWeekOutlook.demandSurge}% demand
                    </span>
                  )}
                  {summary.nextWeekOutlook.vehiclesRecommended > 0 && (
                    <span>
                      {summary.nextWeekOutlook.vehiclesRecommended} vehicles to
                      reprice
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Footer actions */}
            <div className="flex items-center justify-end pt-1">
              <Button
                variant="ghost"
                size="sm"
                className="text-xs gap-1.5 min-h-10 lg:min-h-0 lg:h-8"
                onClick={onRegenerate}
                disabled={generating}
              >
                <RefreshCw
                  className={cn("h-3 w-3", generating && "animate-spin")}
                />
                Regenerate
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
