/**
 * Which tab of a module is open lives in the address as `?tab=<id>`, so a refresh, the Back button
 * and a link sent to a colleague all land on the same tab. One rule, used by the shared tab bar
 * (src/components/common/ModuleTabs.tsx) and by Settings.
 *
 * - Read: the first of `tab` and its aliases that names a tab the page really has.
 * - Unknown or missing value: the fallback, else the first tab.
 * - Write: set `tab`, drop the aliases, keep every other parameter.
 */

export const TAB_PARAM = "tab";

export interface TabParamOptions {
  /** The parameter name. Default "tab". */
  param?: string;
  /** Older names still honoured on read (Vault's `view`). They are removed on write. */
  aliases?: readonly string[];
}

const toParams = (search: URLSearchParams | string): URLSearchParams =>
  typeof search === "string" ? new URLSearchParams(search) : search;

/** The tab named in the address, or null when it names none of `tabIds`. */
export function tabFromSearch(
  search: URLSearchParams | string,
  tabIds: readonly string[],
  { param = TAB_PARAM, aliases = [] }: TabParamOptions = {},
): string | null {
  const params = toParams(search);
  for (const name of [param, ...aliases]) {
    const wanted = params.get(name);
    if (wanted && tabIds.includes(wanted)) return wanted;
  }
  return null;
}

/** The tab to show: the one in the address when it exists, else the fallback when it exists, else the first. */
export function resolveTab(
  search: URLSearchParams | string,
  tabIds: readonly string[],
  fallback?: string,
  options?: TabParamOptions,
): string {
  const fromAddress = tabFromSearch(search, tabIds, options);
  if (fromAddress) return fromAddress;
  if (fallback && tabIds.includes(fallback)) return fallback;
  return tabIds[0] ?? "";
}

/** A copy of the search parameters with the tab set; aliases are dropped, everything else is kept. */
export function withTabParam(
  search: URLSearchParams | string,
  value: string,
  { param = TAB_PARAM, aliases = [] }: TabParamOptions = {},
): URLSearchParams {
  const next = new URLSearchParams(toParams(search));
  for (const alias of aliases) next.delete(alias);
  next.set(param, value);
  return next;
}

/** Which edges of a sideways-scrolling tab row have more tabs beyond them. */
export function scrollEdges(
  { scrollLeft, scrollWidth, clientWidth }: { scrollLeft: number; scrollWidth: number; clientWidth: number },
  slack = 8,
): { start: boolean; end: boolean } {
  const overflow = scrollWidth - clientWidth;
  if (overflow <= slack) return { start: false, end: false };
  return { start: scrollLeft > slack, end: scrollLeft < overflow - slack };
}

/**
 * Width of the scrolling tab row's edge cue from `lg`: a 40 px arrow on a solid ground plus 4 px. Below
 * `lg` (touch widths) there is no arrow and no solid ground, only a short fade (TAB_EDGE_FADE).
 */
export const TAB_EDGE_CUE = 44;

/**
 * How wide each edge cue of the scrolling tab row must be so that no tab is left half-visible beside
 * its arrow: at least the plain cue, grown to cover the whole of any tab that runs under it. A cut icon
 * beside the chevron read as a second arrow, and a cut word (".ocations", "Billin") as a typo. Never
 * more than half the row, so one very wide tab keeps the plain cue. Positions are in one coordinate
 * space (for example, viewport pixels); an edge with nothing more gets 0.
 */
export function edgeCovers(
  tabs: ReadonlyArray<{ left: number; right: number }>,
  viewLeft: number,
  viewRight: number,
  edges: { start: boolean; end: boolean },
  cue = TAB_EDGE_CUE,
  /** A tab's own side padding: only its label (the box minus this) counts as "under" the cue. */
  inset = 0,
): { start: number; end: number } {
  const limit = (viewRight - viewLeft) / 2;
  // A tab whose label merely touches the cue (a snapped tab starts on its edge) is not cut.
  const tolerance = 2;
  let start = 0;
  let end = 0;
  if (edges.start) {
    const zone = viewLeft + cue - tolerance;
    const under = tabs.filter((t) => t.left + inset < zone && t.right - inset > viewLeft);
    const reach = under.length ? Math.max(...under.map((t) => t.right)) - viewLeft : cue;
    start = reach > limit ? cue : Math.max(cue, reach);
  }
  if (edges.end) {
    const zone = viewRight - cue + tolerance;
    const under = tabs.filter((t) => t.right - inset > zone && t.left + inset < viewRight);
    const reach = under.length ? viewRight - Math.min(...under.map((t) => t.left)) : cue;
    end = reach > limit ? cue : Math.max(cue, reach);
  }
  return { start, end };
}

/** Width of the fade at an edge of the scrolling tab row that has more, on touch widths. */
export const TAB_EDGE_FADE = 20;

/**
 * Where the scrolling tab row should be scrolled so the open tab is in view (the plain native pattern).
 * - A tab already whole in view (clear of the end fade) leaves the row where it is: the operator keeps
 *   seeing the tabs around it.
 * - Otherwise the tab is brought to the row's snap position at the start (`padStart` from the left,
 *   which leaves the tail of the tab before it showing as the "more this way" cue), so the tabs after
 *   it show whole; at the end of the row the scroll is clamped, so the tabs before it show instead.
 * `tabLeft` is the tab's offset from the start of the scrolled content.
 */
export function tabScrollTarget({
  tabLeft,
  tabWidth,
  scrollLeft,
  clientWidth,
  scrollWidth,
  padStart = 0,
  padEnd = TAB_EDGE_FADE,
}: {
  tabLeft: number;
  tabWidth: number;
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
  padStart?: number;
  padEnd?: number;
}): number {
  const max = Math.max(0, scrollWidth - clientWidth);
  const visibleStart = scrollLeft + (scrollLeft > 0 ? padStart : 0);
  const visibleEnd = scrollLeft + clientWidth - (scrollLeft < max ? padEnd : 0);
  if (tabLeft >= visibleStart && tabLeft + tabWidth <= visibleEnd) return scrollLeft;
  return Math.min(max, Math.max(0, tabLeft - padStart));
}

/** Whether a label is cut by its column (`truncate`): its full width is wider than the box it has. */
export function tabLabelIsCut(scrollWidth: number, clientWidth: number): boolean {
  if (scrollWidth <= 0 || clientWidth <= 0) return false;
  return scrollWidth > clientWidth + 0.5;
}
