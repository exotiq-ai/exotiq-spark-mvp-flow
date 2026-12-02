import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The house summary row: tabular figures over plain sentence-case labels, separated by hairlines, no boxes.
 * It is the dashboard home's KPI rail made reusable, so every module summarises the same way
 * instead of each drawing its own row of stat cards.
 */

export type KpiTone = "default" | "success" | "warning" | "danger";

export interface KpiRailItem {
  /** Stable key; also used for the test id. */
  key: string;
  label: string;
  /** Already formatted: "12", "$4,250", "38%". */
  value: ReactNode;
  /** One short line of context under the label: "of 54", "3 overdue". */
  hint?: ReactNode;
  /** Colour the figure only when the state itself is the message (overdue money, expired documents). */
  tone?: KpiTone;
  /** Makes the cell a button (for a figure that opens its list). */
  onClick?: () => void;
  /** Accessible name when the cell is a button and the label alone is not enough. */
  actionLabel?: string;
}

const TONE_CLASS: Record<KpiTone, string> = {
  default: "text-foreground",
  success: "text-success-text",
  warning: "text-warning-text",
  danger: "text-destructive-text",
};

/** Tailwind needs literal class names, so the column count is looked up, never built. */
const COLUMNS: Record<number, string> = {
  1: "sm:grid-cols-1",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "sm:grid-cols-4",
  5: "sm:grid-cols-3 lg:grid-cols-5",
  6: "sm:grid-cols-3 lg:grid-cols-6",
};

export function kpiRailColumns(count: number): string {
  return COLUMNS[Math.min(Math.max(count, 1), 6)];
}

/**
 * Cells below the first row on a phone (two columns) get a rule above them; the first row never does.
 * From `sm` up the rail is one row and the rules run between columns instead.
 */
export function kpiCellNeedsTopRule(index: number): boolean {
  return index >= 2;
}

interface KpiRailProps {
  items: KpiRailItem[];
  /** Names the group for assistive tech: "Payment totals". */
  label: string;
  /** "md" is the module default; "lg" matches the dashboard home. */
  size?: "md" | "lg";
  className?: string;
}

export function KpiRail({ items, label, size = "md", className }: KpiRailProps) {
  if (items.length === 0) return null;

  return (
    <dl
      aria-label={label}
      className={cn(
        "grid grid-cols-2 gap-y-4 sm:divide-x sm:divide-border/60",
        kpiRailColumns(items.length),
        className,
      )}
    >
      {items.map((item, index) => {
        const figure = (
          <>
            <dd
              className={cn(
                "m-0 font-semibold leading-none tracking-tight tabular-nums",
                size === "lg" ? "text-[2rem] sm:text-[2.125rem]" : "text-2xl sm:text-[1.75rem]",
                TONE_CLASS[item.tone ?? "default"],
              )}
            >
              {item.value}
            </dd>
            <dt className="mt-1.5 text-xs font-medium text-muted-foreground">
              {item.label}
            </dt>
            {item.hint != null && (
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{item.hint}</p>
            )}
          </>
        );

        return (
          <div
            key={item.key}
            data-testid={`kpi-${item.key}`}
            className={cn(
              "min-w-0 py-2 sm:px-5 sm:py-0 sm:first:pl-0 sm:last:pr-0",
              kpiCellNeedsTopRule(index) && "border-t border-border/60 sm:border-t-0",
              // Past one row on tablet (5–6 items), later rows get their rule back.
              items.length > 4 && index >= 3 && "sm:border-t sm:pt-4 lg:border-t-0 lg:pt-0",
            )}
          >
            {item.onClick ? (
              <button
                type="button"
                onClick={item.onClick}
                aria-label={item.actionLabel}
                className="-m-1 flex w-full min-h-[44px] flex-col items-start rounded-md p-1 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {figure}
              </button>
            ) : (
              <div className="flex flex-col items-start">{figure}</div>
            )}
          </div>
        );
      })}
    </dl>
  );
}

export default KpiRail;
