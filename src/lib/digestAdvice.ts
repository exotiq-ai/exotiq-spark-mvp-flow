// The weekly digest's advice line. The generator writes one sentence that mixes advice with the
// week's own figure ("Review your fleet pricing — rentals this week brought in $176,318."); the figure
// and the dates are already printed above it, so only the advice is kept.

import { digestTopActionText } from "@/lib/dashboardHome";

/** A clause that only restates a figure: it carries an amount, a percentage or "brought in". */
const RESTATES_FIGURE = /[$€£¥]\s?\d|\d[\d,.]*\s?%|\bbrought in\b|\bgenerated\b|\bearned\b/i;

/**
 * The advice clause(s) of the digest's sentence, or null when nothing is left once the restated
 * figure is removed. An old digest says "that week", never "this week" (digestTopActionText), but no
 * date prefix: the card's heading already names the dates.
 */
export function digestAdviceText(topAction: string | null | undefined, stale: boolean): string | null {
  const text = digestTopActionText(topAction, stale, null);
  if (!text) return null;
  const clauses = text
    .split(/\s+[—–-]\s+|;\s+|(?<=[.!?])\s+/)
    .map((clause) => clause.trim())
    .filter((clause) => clause.length > 0 && !RESTATES_FIGURE.test(clause));
  if (clauses.length === 0) return null;
  const joined = clauses.join(". ").replace(/[.,;:\s]+$/, "");
  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`;
}
