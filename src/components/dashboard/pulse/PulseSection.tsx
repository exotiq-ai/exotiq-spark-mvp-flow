import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PulseSectionProps {
  title: string;
  /** A count beside the heading (never inside it). */
  count?: number;
  /** Red only when the count is the problem (late returns). */
  countTone?: "neutral" | "destructive";
  /** Shown as one muted line, without a box, when the section has nothing in it. */
  emptyText?: string;
  isEmpty?: boolean;
  className?: string;
  children?: ReactNode;
}

/**
 * One flat section of Pulse → Happening now: a heading with its count, then the rows on hairlines.
 * It replaced four collapsible icon cards (round 3): the page is short, so collapsing saved nothing, and an
 * empty section drew a full bordered card. A quiet section is now one muted line.
 */
export const PulseSection = ({
  title,
  count,
  countTone = "neutral",
  emptyText,
  isEmpty = false,
  className,
  children,
}: PulseSectionProps) => (
  <section className={cn("min-w-0", className)}>
    <div className="flex items-baseline gap-2 pb-2">
      <h2 className="text-base font-semibold">{title}</h2>
      {count !== undefined && (
        <span
          className={cn(
            "text-sm font-semibold tabular-nums",
            countTone === "destructive" && count > 0 ? "text-destructive-text" : "text-muted-foreground",
          )}
        >
          {count}
        </span>
      )}
    </div>
    {isEmpty ? <p className="text-sm text-muted-foreground">{emptyText}</p> : children}
  </section>
);
