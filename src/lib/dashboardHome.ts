import type { DailyBriefIssue } from "@/hooks/useDailyBrief";

/**
 * Small rules for the dashboard home (the daily brief and the weekly digest), kept out of the
 * components so they can be tested on their own.
 */

type TieredIssue = Pick<DailyBriefIssue, "id" | "severity">;

/**
 * Which tier a brief item is drawn in. "Needs you now" (red dot, semibold) for high severity, and for
 * urgent tasks: a row whose own words say "urgent" is never drawn with the quiet heads-up dot.
 */
export function briefIssueTier(issue: TieredIssue): "critical" | "headsup" {
  return issue.severity === "high" || issue.id === "urgent-tasks" ? "critical" : "headsup";
}

/** The items as one list: the critical tier first, each tier keeping its ranked order. */
export function orderBriefIssues<T extends TieredIssue>(issues: readonly T[]): T[] {
  return [
    ...issues.filter((issue) => briefIssueTier(issue) === "critical"),
    ...issues.filter((issue) => briefIssueTier(issue) === "headsup"),
  ];
}

/**
 * The digest's one-line advice. A digest is kept until someone makes a new one, so the sentence the
 * generator wrote ("rentals this week brought in …") can be about a week long gone. For an old
 * digest the sentence names its own dates and says "that week", never "this week".
 */
export function digestTopActionText(
  topAction: string | null | undefined,
  stale: boolean,
  range: string | null,
): string | null {
  const text = topAction?.trim();
  if (!text) return null;
  if (!stale) return text;
  const pastTense = text.replace(/\bthis week('s)?\b/gi, (_match, possessive?: string) =>
    possessive ? "that week's" : "that week",
  );
  return range ? `${range}: ${pastTense}` : pastTense;
}

/**
 * The bookings figure in the digest counts bookings COMPLETED in the week (returned), while revenue
 * counts every rental day inside it. Labelled "Bookings", a 0 beside $176K read as a contradiction.
 */
export function digestCompletedLabel(count: number): string {
  return `${count.toLocaleString()} completed`;
}
