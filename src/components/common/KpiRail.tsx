import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn, formatCurrency, formatCurrencyCompact } from "@/lib/utils";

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
  /**
   * For a cell that is a filter (it narrows the list below): true when it is the filter that is on,
   * false when it is off. Leave it out for a cell that only opens something. A filter cell carries
   * `aria-pressed`, a dotted underline on its label at rest (so it reads as pressable without
   * hover, on touch too) and, when on, a Gulf Blue label with a solid underline. No tinted block: the
   * cells have no inner padding, so a tint sat flush against the figure and the hint (round 5).
   */
  pressed?: boolean;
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
 * Phone is always two columns. Four figures stay 2 x 2 until `lg`: at 768 px, beside the 72 px rail
 * and the page padding, four columns would be about 160 px each, so a seven-digit figure at the rail's
 * size would have to be shortened in every module; two columns keep it whole.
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
    // The full edge: the rail mostly sits straight on the grey page, where 60 % of it did not show.
    "min-w-0 border-border py-2 sm:py-0",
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

/**
 * Whether a money figure has to be shortened: only when its full form is wider than the room its
 * cell has. One rule for every summary row, by room and not by viewport, so a tablet never shows
 * "$2.3M" in a column where "$2,314,866" fits.
 */
export function kpiMoneyShouldShorten(fullWidth: number, availableWidth: number): boolean {
  if (fullWidth <= 0 || availableWidth <= 0) return false;
  return fullWidth > availableWidth + 0.5;
}

/**
 * A money figure for a KpiRail cell: the full amount, shortened ("$2.31M") only when the full form
 * does not fit the cell. The full amount is always in the title and in the accessible text.
 */
export function KpiMoney({
  amount,
  format = (n: number) => formatCurrency(n),
  formatShort = (n: number) => formatCurrencyCompact(n),
}: {
  amount: number;
  format?: (amount: number) => string;
  formatShort?: (amount: number) => string;
}) {
  const full = format(amount);
  const short = formatShort(amount);
  const ref = useRef<HTMLSpanElement>(null);
  const [useShort, setUseShort] = useState(false);
  const [widthTick, setWidthTick] = useState(0);

  // Measured before paint: with the full form drawn, shorten if it is wider than the cell.
  useLayoutEffect(() => {
    const el = ref.current;
    const cell = el?.closest<HTMLElement>("[data-kpi-cell]");
    if (!el || !cell || useShort) return;
    const style = window.getComputedStyle(cell);
    const room = cell.clientWidth - parseFloat(style.paddingLeft || "0") - parseFloat(style.paddingRight || "0");
    if (kpiMoneyShouldShorten(el.scrollWidth, room)) setUseShort(true);
  }, [useShort, widthTick, full]);

  // When the cell's width changes, try the full form again.
  useEffect(() => {
    const cell = ref.current?.closest<HTMLElement>("[data-kpi-cell]");
    if (!cell || typeof ResizeObserver === "undefined") return;
    let lastWidth = cell.clientWidth;
    const observer = new ResizeObserver(() => {
      if (cell.clientWidth === lastWidth) return;
      lastWidth = cell.clientWidth;
      setUseShort(false);
      setWidthTick((tick) => tick + 1);
    });
    observer.observe(cell);
    return () => observer.disconnect();
  }, []);

  if (short === full) return <>{full}</>;
  return (
    <span ref={ref} title={full} className="whitespace-nowrap">
      {useShort ? (
        <>
          <span aria-hidden="true">{short}</span>
          <span className="sr-only">{full}</span>
        </>
      ) : (
        full
      )}
    </span>
  );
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
        const isFilter = item.onClick != null && item.pressed !== undefined;

        return (
          <div
            key={item.key}
            data-testid={`kpi-${item.key}`}
            data-kpi-cell=""
            className={cn(
              "flex flex-col items-start",
              kpiCellLayout(index, items.length),
              item.onClick && "group relative min-h-[44px]",
            )}
          >
            <dt
              id={termId}
              className={cn(
                "order-2 mt-1.5 text-xs font-medium",
                isFilter
                  ? item.pressed
                    ? "text-primary-text underline decoration-primary decoration-2 underline-offset-4"
                    : "text-muted-foreground underline decoration-dotted decoration-muted-foreground/70 underline-offset-4 group-hover:text-foreground"
                  : cn("text-muted-foreground", item.onClick && "group-hover:text-foreground"),
              )}
            >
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
                  aria-pressed={isFilter ? item.pressed : undefined}
                  {...(actionNamesFigure
                    ? { "aria-label": item.actionLabel }
                    : { "aria-labelledby": [termId, figureId, item.actionLabel ? actionId : null].filter(Boolean).join(" ") })}
                  className={cn(
                    // Hover darkens the label; no tinted block, which would sit flush against the figure.
                    "text-left after:absolute after:inset-0 after:rounded-md after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring",
                  )}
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
