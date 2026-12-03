import { useLayoutEffect, useState } from "react";

/**
 * The narrowest controls row in which Margin's inline filter bar always fits, in its widest state (round 8,
 * fable-B R8-1). The row has one fixed height and never wraps (so the tab bar under it never moves), so the bar
 * may only be shown where nothing can be pushed past the edge. Widths as measured at 1440 (round 9 states),
 * with two-digit days and counts, and the menus' chevrons (round 9, opus-B R9-2: 16 px and an 8 px gap, less
 * 4 px tucked into the padding, so 20 px per menu):
 *
 *   period select 160 + "From: Dec 31, 2026" 184 + "To: Dec 31, 2026" 166
 *   + Locations 94 + Vehicles 83 + Sources 81, each + a 45 px count badge + a 20 px chevron = 453
 *   + Reset 92 + six 8 px gaps 48                                                    = 1103 px
 *
 * Narrower than this the row holds the "Filters" button and sheet. The width is the row's own (the page beside
 * the sidebar), so an open or collapsed sidebar is accounted for: the bar shows at 1280 with the sidebar
 * collapsed and at 1440 and up either way (the 1440 row beside the open sidebar is 1121 px); the button shows on
 * phones, tablets, 1024, 1280 and 1366 with the sidebar open (976 and about 1047).
 */
export const MARGIN_INLINE_FILTERS_MIN_WIDTH = 1110;

export function marginFiltersFitInline(rowWidth: number): boolean {
  return rowWidth >= MARGIN_INLINE_FILTERS_MIN_WIDTH;
}

/**
 * Whether the inline bar fits the given row. The row's width does not depend on what it holds (it fills the
 * header's line), so switching between bar and button never feeds back into the measurement. Measured before
 * paint, so a wide screen does not flash the button first. Until the row exists the answer is "no".
 */
export function useMarginFiltersFitInline(row: HTMLElement | null): boolean {
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    if (!row) return;
    setWidth(row.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setWidth(row.getBoundingClientRect().width));
    observer.observe(row);
    return () => observer.disconnect();
  }, [row]);

  return marginFiltersFitInline(width);
}
