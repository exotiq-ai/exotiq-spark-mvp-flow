// Home's punch list: the order its rows are shown in, and where each row leads.
// Pure, so the rules are tested without rendering the dashboard.

import { briefIssueTier } from "@/lib/dashboardHome";

export interface BriefIssueLike {
  id: string;
  severity: "high" | "medium" | "low";
  category?: string;
  title: string;
  module?: string;
  meta?: Record<string, unknown>;
}

/**
 * Rank for the role, on top of the tier. The base comes from the tier the row is drawn in, not the raw
 * severity, so a row marked urgent is never pushed under "See N more" by a less urgent one.
 */
export function briefIssueRank(issue: BriefIssueLike, role: string | null): number {
  const base =
    briefIssueTier(issue) === "critical" ? 30 : issue.severity === "medium" ? 20 : 10;
  if (role === "owner" || role === "admin") {
    if (issue.category === "payment" || issue.category === "pricing") return base + 5;
  } else if (role === "manager") {
    if (issue.category === "booking" || issue.category === "task") return base + 5;
  } else if (role === "operator") {
    if (issue.category === "task" || issue.category === "maintenance") return base + 5;
  }
  return base;
}

export function rankBriefIssues<T extends BriefIssueLike>(issues: readonly T[], role: string | null): T[] {
  return [...issues].sort((a, b) => briefIssueRank(b, role) - briefIssueRank(a, role));
}

/** How many things a row counts: `meta.count` when the row carries it, else the title's leading number. */
export function briefIssueCount(issue: BriefIssueLike): number | null {
  const fromMeta = issue.meta?.count;
  if (typeof fromMeta === "number") return fromMeta;
  const match = issue.title.match(/^(\d+)\s/);
  return match ? Number(match[1]) : null;
}

export type BriefIssueTarget =
  | { kind: "booking"; bookingId: string }
  | { kind: "payments" }
  | { kind: "task"; taskId: string }
  | { kind: "damage"; damageClaimId: string }
  | { kind: "maintenance" }
  | { kind: "path"; moduleId: string; query?: Record<string, string> }
  | { kind: "module"; moduleId: string }
  | { kind: "none" };

/**
 * Where a row leads. A row that counts several things opens a page that lists them, never the first
 * of them alone and never a page that shows none of them.
 */
export function briefIssueTarget(issue: BriefIssueLike): BriefIssueTarget {
  const meta = issue.meta ?? {};
  const str = (v: unknown) => (v == null || v === "" ? undefined : String(v));
  const bookingId = str(meta.bookingId);
  const taskId = str(meta.taskId);
  const damageClaimId = str(meta.damageClaimId);
  const vehicleId = str(meta.vehicleId);
  const single = briefIssueCount(issue) === 1;

  switch (issue.id) {
    case "overdue-returns":
      if (bookingId) return { kind: "booking", bookingId };
      break;
    case "pending-confirmations":
      // One opens it; several go to Bookings, whose Pending approval panel lists them all (open by default).
      if (bookingId && single) return { kind: "booking", bookingId };
      return { kind: "module", moduleId: "book" };
    case "never-picked-up":
      // One opens it; several go to Bookings' "Needs closing" list, which shows exactly these bookings.
      if (bookingId && single) return { kind: "booking", bookingId };
      return { kind: "path", moduleId: "book", query: { view: "never-picked-up" } };
    case "outstanding-balance":
      // The Payments list: Home and Payments count "outstanding" by one rule (src/lib/outstandingBalances.ts),
      // so the list shows exactly the bookings this row counts.
      return { kind: "payments" };
    case "overdue-tasks":
    case "urgent-tasks":
      if (taskId) return { kind: "task", taskId };
      break;
    case "open-damage":
      if (damageClaimId) return { kind: "damage", damageClaimId };
      break;
    case "maintenance":
      return { kind: "maintenance" };
    case "pricing-opportunity":
      if (vehicleId) return { kind: "path", moduleId: "motoriq", query: { vehicleId } };
      break;
  }
  return issue.module ? { kind: "module", moduleId: issue.module } : { kind: "none" };
}
