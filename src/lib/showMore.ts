// "Show N more" paging, shared by Payments, Customers, Fleet and Pricing: a first step of rows is
// mounted and a button adds the next step. A row the operator must not lose sight of (a price with
// unsaved edits, a selected car) stays mounted even when it sits past the current step.

/** Cards or rows mounted per step in Fleet, Pricing and Customers. */
export const SHOW_MORE_STEP = 24;

export interface ShowMoreResult<T> {
  /** Rows to mount, in their original order. */
  shown: T[];
  /** Rows not mounted yet. */
  remaining: number;
  /** How many the next press adds: a full step, or what is left. */
  nextStep: number;
}

export function showMoreSlice<T>(
  items: T[],
  visibleCount: number,
  options: { step?: number; keep?: (item: T) => boolean } = {},
): ShowMoreResult<T> {
  const step = options.step ?? SHOW_MORE_STEP;
  const limit = Math.max(0, visibleCount);
  const keep = options.keep;
  const shown = keep ? items.filter((item, index) => index < limit || keep(item)) : items.slice(0, limit);
  const remaining = items.length - shown.length;
  return { shown, remaining, nextStep: Math.min(step, remaining) };
}

/** Steps needed for the row at `index` to be mounted (for a deep link that scrolls to a row). */
export function showMoreCountFor(index: number, step: number = SHOW_MORE_STEP): number {
  return Math.ceil((Math.max(0, index) + 1) / step) * step;
}
