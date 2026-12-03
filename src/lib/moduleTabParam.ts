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

/** Whether a label is cut by its column (`truncate`): its full width is wider than the box it has. */
export function tabLabelIsCut(scrollWidth: number, clientWidth: number): boolean {
  if (scrollWidth <= 0 || clientWidth <= 0) return false;
  return scrollWidth > clientWidth + 0.5;
}
