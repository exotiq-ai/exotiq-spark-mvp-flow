import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SECTION_CARD, SECTION_CARD_EMPTY, SECTION_CARD_HEADER } from "@/lib/homeSurface";

interface PulseSectionProps {
  title: string;
  /** A count beside the heading (never inside it). */
  count?: number;
  /** Red only when the count is the problem (late returns). */
  countTone?: "neutral" | "destructive";
  /** Shown as one muted line under the heading when the section has nothing in it. */
  emptyText?: string;
  isEmpty?: boolean;
  className?: string;
  children?: ReactNode;
}

/**
 * One section of Pulse → Happening now: a card (src/lib/homeSurface.ts, SECTION_CARD) with the heading and its
 * count in its header row and the rows on hairlines inside it. It replaced four collapsible icon cards (round 3),
 * then sat flat on the page; since round 16 each section is one card, as on Home. A quiet section keeps its card
 * and heading, with one muted line.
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
  <section className={cn(SECTION_CARD, "min-w-0", className)}>
    <div className={SECTION_CARD_HEADER}>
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
    {isEmpty ? <p className={SECTION_CARD_EMPTY}>{emptyText}</p> : children}
  </section>
);
