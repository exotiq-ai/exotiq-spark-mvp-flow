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

/** Width of the scrolling tab row's edge cue: a 40 px arrow on a solid ground plus 4 px. */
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
): { start: number; end: number } {
  const limit = (viewRight - viewLeft) / 2;
  let start = 0;
  let end = 0;
  if (edges.start) {
    const zone = viewLeft + cue;
    const under = tabs.filter((t) => t.left < zone && t.right > viewLeft);
    const reach = under.length ? Math.max(...under.map((t) => t.right)) - viewLeft : cue;
    start = reach > limit ? cue : Math.max(cue, reach);
  }
  if (edges.end) {
    const zone = viewRight - cue;
    const under = tabs.filter((t) => t.right > zone && t.left < viewRight);
    const reach = under.length ? viewRight - Math.min(...under.map((t) => t.left)) : cue;
    end = reach > limit ? cue : Math.max(cue, reach);
  }
  return { start, end };
}

/** Whether a label is cut by its column (`truncate`): its full width is wider than the box it has. */
export function tabLabelIsCut(scrollWidth: number, clientWidth: number): boolean {
  if (scrollWidth <= 0 || clientWidth <= 0) return false;
  return scrollWidth > clientWidth + 0.5;
}
