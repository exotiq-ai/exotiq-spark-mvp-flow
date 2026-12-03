/**
 * Words for the bell's panel.
 *
 * "Clear all" deletes every stored notification of the signed-in user from the database (all rows, not only the
 * up to 50 the panel has loaded), and only hides the AI insights, which are worked out from fleet data and come
 * back while they still apply. The confirm step says exactly that.
 */

/** The panel loads at most this many stored notifications (useNotifications). */
export const NOTIFICATIONS_LOADED_MAX = 50;

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export interface ClearAllCounts {
  /** Stored notifications loaded in the panel. */
  stored: number;
  /** How many of those are unread. */
  storedUnread: number;
  /** AI insights currently shown. */
  insights: number;
}

export function clearAllDescription({ stored, storedUnread, insights }: ClearAllCounts): string {
  const parts: string[] = [];
  if (stored > 0) {
    const capped = stored >= NOTIFICATIONS_LOADED_MAX;
    const n = capped ? `${stored} or more` : String(stored);
    const unread =
      storedUnread > 0 ? `, including ${capped ? "at least " : ""}${storedUnread} unread` : "";
    parts.push(
      `This deletes ${n} ${plural(stored, "notification", "notifications")}${unread}. This can't be undone.`,
    );
  }
  if (insights > 0) {
    parts.push(
      stored > 0
        ? "AI insights are only hidden and come back while they still apply."
        : `This hides ${insights} AI ${plural(insights, "insight", "insights")}. They come back while they still apply.`,
    );
  }
  return parts.join(" ");
}

/** Sentence-case label for an AI insight's level, never the raw key. */
export const AI_LEVEL_LABEL: Record<"critical" | "high" | "medium" | "info", string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  info: "Info",
};
