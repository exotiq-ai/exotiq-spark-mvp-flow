import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The house summary row: tabular figures over plain sentence-case labels, separated by hairlines, no boxes.
 * It is the dashboard home's KPI rail made reusable, so every module summarises the same way
 * instead of each drawing its own row of stat cards.
 *
 * Markup is a real description list: `dl > div > dt, dd, dd`. The label (dt) comes first in the DOM so
 * a screen reader hears "Outstanding, $4,250"; CSS `order` draws the figure on top.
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
  /**
   * What the button does, for assistive tech: "Show overdue payments". The label and the figure are
   * always part of the button's name; this is added after them (or used alone when it already
   * states the figure).
   */
  actionLabel?: string;
}

const TONE_CLASS: Record<KpiTone, string> = {
  default: "text-foreground",
  success: "text-success-text",
  warning: "text-warning-text",
  danger: "text-destructive-text",
};

const MAX_COLUMNS = 6;

/**
 * Tailwind needs literal class names, so the column count is looked up, never built.
 * Phone is always two columns. Four figures stay 2 x 2 until `lg`: beside the sidebar a tablet column
 * is about 150 px, too narrow for seven-digit money in four columns.
 */
const COLUMNS: Record<number, string> = {
  1: "sm:grid-cols-1",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-4",
  5: "sm:grid-cols-3 lg:grid-cols-5",
  6: "sm:grid-cols-3 lg:grid-cols-6",
};

/** Columns between `sm` and `lg`, matching COLUMNS above. */
const TABLET_COLUMNS: Record<number, number> = { 1: 1, 2: 2, 3: 3, 4: 2, 5: 3, 6: 3 };

const clampCount = (count: number) => Math.min(Math.max(count, 1), MAX_COLUMNS);

export function kpiRailColumns(count: number): string {
  return COLUMNS[clampCount(count)];
}

/**
 * Cells below the first row on a phone (two columns) get a rule above them; the first row never does.
 */
export function kpiCellNeedsTopRule(index: number): boolean {
  return index >= 2;
}

/** A last cell left alone on a phone row takes the whole row, so its rule runs the full width. */
export function kpiCellSpansPhoneRow(index: number, count: number): boolean {
  return index === count - 1 && count % 2 === 1;
}

const TABLET_SPAN: Record<number, string> = { 1: "sm:col-span-1", 2: "sm:col-span-2", 3: "sm:col-span-3" };

/**
 * Every layout class for one cell, by its row and column at each width:
 * phone (2 columns, rules between rows only), tablet (`sm`, see TABLET_COLUMNS) and desktop (`lg`,
 * one row). Rules are drawn per cell rather than with `divide-x`, which put a left rule and a left
 * inset on the first cell of every wrapped row.
 */
export function kpiCellLayout(index: number, count: number): string {
  const tabletCols = TABLET_COLUMNS[clampCount(count)];
  const desktopCols = clampCount(count);
  const isLast = index === count - 1;

  const tabletCol = index % tabletCols;
  const tabletRow = Math.floor(index / tabletCols);
  const desktopCol = index % desktopCols;
  const desktopRow = Math.floor(index / desktopCols);

  // A short last row on a tablet (five figures: 3 + 2) is filled by its last cell.
  const tabletSpan = isLast && tabletRow > 0 ? tabletCols - tabletCol : 1;
  const tabletEndsRow = tabletCol + tabletSpan === tabletCols;
  const desktopEndsRow = desktopCol === desktopCols - 1 || isLast;
  const phoneSpan = kpiCellSpansPhoneRow(index, count);

  return cn(
    "min-w-0 border-border/60 py-2 sm:py-0",
    // Phone
    kpiCellNeedsTopRule(index) && "border-t",
    phoneSpan && "col-span-2",
    // Tablet
    (phoneSpan || tabletSpan > 1) && TABLET_SPAN[tabletSpan],
    tabletRow > 0 ? "sm:border-t sm:pt-4" : kpiCellNeedsTopRule(index) && "sm:border-t-0",
    tabletCol > 0 && "sm:border-l sm:pl-5",
    !tabletEndsRow && "sm:pr-5",
    // Desktop: back to one row.
    tabletSpan > 1 && "lg:col-span-1",
    tabletRow > 0 && desktopRow === 0 && "lg:border-t-0 lg:pt-0",
    tabletCol === 0 && desktopCol > 0 && "lg:border-l lg:pl-5",
    tabletEndsRow && !desktopEndsRow && "lg:pr-5",
  );
}

interface KpiRailProps {
  items: KpiRailItem[];
  /** Names the group for assistive tech: "Payment totals". */
  label: string;
  /** "md" is the module default; "lg" matches the dashboard home. */
  size?: "md" | "lg";
  className?: string;
}

const isPlainText = (value: ReactNode): value is string | number =>
  typeof value === "string" || typeof value === "number";

export function KpiRail({ items, label, size = "md", className }: KpiRailProps) {
  const baseId = useId();
  if (items.length === 0) return null;

  return (
    <dl
      aria-label={label}
      className={cn("grid grid-cols-2 gap-x-4 gap-y-4 sm:gap-x-0", kpiRailColumns(items.length), className)}
    >
      {items.map((item, index) => {
        const termId = `${baseId}-${item.key}-term`;
        const figureId = `${baseId}-${item.key}-figure`;
        const actionId = `${baseId}-${item.key}-action`;
        // An action label that already states the figure is a complete name on its own.
        const actionNamesFigure =
          item.actionLabel != null && isPlainText(item.value) && item.actionLabel.includes(String(item.value));

        return (
          <div
            key={item.key}
            data-testid={`kpi-${item.key}`}
            className={cn(
              "flex flex-col items-start",
              kpiCellLayout(index, items.length),
              item.onClick && "relative min-h-[44px]",
            )}
          >
            <dt id={termId} className="order-2 mt-1.5 text-xs font-medium text-muted-foreground">
              {item.label}
            </dt>
            <dd
              className={cn(
                "order-1 m-0 max-w-full font-semibold leading-none tracking-tight tabular-nums [overflow-wrap:anywhere]",
                // The size steps up at lg, not sm: a tablet column beside the sidebar is narrow.
                size === "lg" ? "text-[1.75rem] lg:text-[2.125rem]" : "text-2xl lg:text-[1.75rem]",
                TONE_CLASS[item.tone ?? "default"],
              )}
            >
              {item.onClick ? (
                // The button sits inside the dd (a button cannot wrap dt/dd); its ::after stretches the
                // hit area over the whole cell, so the label and hint are part of the target.
                <button
                  type="button"
                  onClick={item.onClick}
                  {...(actionNamesFigure
                    ? { "aria-label": item.actionLabel }
                    : { "aria-labelledby": [termId, figureId, item.actionLabel ? actionId : null].filter(Boolean).join(" ") })}
                  className="text-left after:absolute after:inset-0 after:rounded-md after:content-[''] after:transition-colors hover:after:bg-foreground/5 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                >
                  <span id={figureId}>{item.value}</span>
                  {item.actionLabel && !actionNamesFigure && (
                    <span id={actionId} className="sr-only">
                      {item.actionLabel}
                    </span>
                  )}
                </button>
              ) : (
                item.value
              )}
            </dd>
            {item.hint != null && (
              <dd className="order-3 m-0 mt-0.5 text-xs text-muted-foreground tabular-nums">{item.hint}</dd>
            )}
          </div>
        );
      })}
    </dl>
  );
}

export default KpiRail;
