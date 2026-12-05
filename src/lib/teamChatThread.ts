// Pure rules for the Team Chat thread: search highlighting, the search pattern, and how loaded pages combine.

/** Escapes every character that has a meaning in a regular expression, so user text matches literally. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Escapes the two `ilike` wildcards (and the escape character itself), so a search for "50%" or "a_b" matches
 * that text and not "any characters".
 */
export function escapeLikePattern(text: string): string {
  return text.replace(/[\\%_]/g, '\\$&');
}

export interface HighlightSegment {
  text: string;
  match: boolean;
}

/**
 * Splits `text` into plain and matching parts for a case-insensitive search. Never builds a pattern from the raw
 * query: "+1 480", "(480", ":)" or "?" are searched for as written (they used to crash the chat panel).
 */
export function highlightSegments(text: string, query: string): HighlightSegment[] {
  const needle = query.trim();
  if (!needle || !text) return text ? [{ text, match: false }] : [];
  const pattern = new RegExp(escapeRegExp(needle), 'gi');
  const segments: HighlightSegment[] = [];
  let last = 0;
  let found: RegExpExecArray | null;
  while ((found = pattern.exec(text)) !== null) {
    if (found.index > last) segments.push({ text: text.slice(last, found.index), match: false });
    segments.push({ text: found[0], match: true });
    last = found.index + found[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last), match: false });
  return segments;
}

interface Timed {
  id: string;
  created_at: string;
}

/**
 * A live refresh reloads the newest page. Messages the operator loaded with "Load older messages" are older than
 * that page and are kept; when the page came back short it is the whole history and replaces everything.
 */
export function mergeNewestPage<T extends Timed>(previous: readonly T[], newestPage: readonly T[], pageIsFull: boolean): T[] {
  if (!pageIsFull || newestPage.length === 0) return [...newestPage];
  const oldestInPage = newestPage[0].created_at;
  const pageIds = new Set(newestPage.map((m) => m.id));
  const older = previous.filter((m) => m.created_at < oldestInPage && !pageIds.has(m.id));
  return [...older, ...newestPage];
}

/** Older messages go above what is loaded; a message already on screen is never listed twice. */
export function prependOlderPage<T extends Timed>(previous: readonly T[], olderPage: readonly T[]): T[] {
  const loaded = new Set(previous.map((m) => m.id));
  return [...olderPage.filter((m) => !loaded.has(m.id)), ...previous];
}

/** The ids a page replies to that are not in the page itself (fetched separately so every reply shows its parent). */
export function missingReplyParents(page: ReadonlyArray<{ id: string; reply_to?: string | null }>): string[] {
  const inPage = new Set(page.map((m) => m.id));
  return Array.from(new Set(page.map((m) => m.reply_to).filter((id): id is string => !!id && !inPage.has(id))));
}

/** How close to the newest message (in px) still counts as "reading the newest". */
export const NEAR_NEWEST_PX = 80;

/** Whether a scroller is within `NEAR_NEWEST_PX` of its bottom. */
export function isNearBottom(el: { scrollHeight: number; scrollTop: number; clientHeight: number }): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_NEWEST_PX;
}

/**
 * When a new newest message arrives, the thread follows it only when the operator was already at the newest
 * message, sent it themselves, or the thread has just opened. Otherwise it stays where they are reading and
 * offers a "New messages" jump.
 */
export function followsNewest({ firstShow, nearBottom, newestIsOwn }: { firstShow: boolean; nearBottom: boolean; newestIsOwn: boolean }): boolean {
  return firstShow || nearBottom || newestIsOwn;
}
