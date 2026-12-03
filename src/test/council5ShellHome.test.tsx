import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { briefIssueTarget, rankBriefIssues, type BriefIssueLike } from "@/lib/briefIssueRouting";
import { activityRefsText, groupActivities } from "@/lib/activityGroups";
import { upcomingMoves } from "@/lib/homeUpcoming";
import { digestAdviceText } from "@/lib/digestAdvice";
import { followScrollOffset } from "@/lib/followScroll";
import { badgeVariants } from "@/components/ui/badge";
import { CardTitle } from "@/components/ui/card";
import { CookieConsentBanner } from "@/components/compliance/CookieConsentBanner";

// Council round 5, area S: Home (punch list, tiles, digest, recent activity), the cookie banner, the
// shared Badge and CardTitle, the rail icons and the Settings section list.

const issue = (over: Partial<BriefIssueLike>): BriefIssueLike => ({
  id: "x",
  severity: "medium",
  title: "",
  ...over,
});

describe("Home punch list order (opus-A M11)", () => {
  it("ranks an urgent-task row with the urgent tier, above every heads-up row", () => {
    const issues = [
      issue({ id: "pending-confirmations", severity: "medium", category: "booking", title: "2 bookings need confirming" }),
      issue({ id: "never-picked-up", severity: "medium", category: "booking", title: "3 bookings never picked up" }),
      issue({ id: "open-damage", severity: "medium", category: "damage", title: "1 open damage claim" }),
      issue({ id: "maintenance", severity: "low", category: "maintenance", title: "Maintenance due" }),
      issue({ id: "pricing-opportunity", severity: "low", category: "pricing", title: "Raise rates" }),
      issue({ id: "urgent-tasks", severity: "medium", category: "task", title: "2 urgent tasks" }),
    ];
    const ranked = rankBriefIssues(issues, "manager").map((i) => i.id);
    expect(ranked[0]).toBe("urgent-tasks");
    expect(ranked.slice(0, 5)).toContain("urgent-tasks");
  });
});

describe("where a Home row leads (fable-A R4-4, R4-1)", () => {
  it("several bookings never picked up open Pulse's attention list, one opens the booking", () => {
    expect(
      briefIssueTarget(issue({ id: "never-picked-up", title: "3 bookings never picked up", meta: { bookingId: "b1", count: 3 } })),
    ).toEqual({ kind: "path", moduleId: "book", query: { view: "never-picked-up" } });
    expect(
      briefIssueTarget(issue({ id: "never-picked-up", title: "1 booking never picked up", meta: { bookingId: "b1", count: 1 } })),
    ).toEqual({ kind: "booking", bookingId: "b1" });
  });

  it("several bookings needing confirmation open Bookings (its Pending approval panel), not the first one", () => {
    expect(
      briefIssueTarget(issue({ id: "pending-confirmations", title: "4 bookings need confirming", meta: { bookingId: "b1" } })),
    ).toEqual({ kind: "module", moduleId: "book" });
    expect(
      briefIssueTarget(issue({ id: "pending-confirmations", title: "1 booking needs confirming", meta: { bookingId: "b1" } })),
    ).toEqual({ kind: "booking", bookingId: "b1" });
  });

  it("outstanding balances open the Payments list without a booking id", () => {
    expect(
      briefIssueTarget(issue({ id: "outstanding-balance", severity: "high", title: "38 balances outstanding", meta: { bookingId: "b1" } })),
    ).toEqual({ kind: "payments" });
  });
});

describe("Recent activity (opus-A R4-11, fable-A R4-16, opus-C R4-5)", () => {
  const request = (id: string, ref: string) => ({
    id,
    activity_type: "marketplace_booking_created",
    entity_type: "booking",
    entity_id: `bk-${id}`,
    metadata: { booking_ref: ref },
    user_name: "Owner",
    created_at: "2026-11-12T10:00:00Z",
  });

  it("folds a run of the same event into one line with its references", () => {
    const groups = groupActivities([request("1", "BK-03634"), request("2", "BK-03633"), request("3", "BK-03632")]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ actor: null, count: 3, bookingId: null });
    expect(activityRefsText(groups[0].refs, groups[0].count)).toBe("BK-03634 and 2 more");
  });

  it("keeps a single event openable", () => {
    const [one] = groupActivities([request("1", "BK-03634")]);
    expect(one.bookingId).toBe("bk-1");
    expect(activityRefsText(one.refs, one.count)).toBe("BK-03634");
  });

  // Owner, 2026-12-03: the list sits on a Home card (ownerFeedbackHomeCards.test.ts); still no timeline rail.
  it("is a plain list with the booking-site globe, not a timeline", () => {
    const src = readFileSync("src/components/dashboard/widgets/LiveActivityStrip.tsx", "utf8");
    expect(src).not.toContain("hairline rail");
    expect(src).toContain("divide-y divide-border/60");
    expect(src).toContain("Globe");
  });
});

describe("Next 4 hours (sonnet-A M1)", () => {
  const now = new Date("2026-12-02T10:00:00");
  const horizon = new Date("2026-12-02T14:00:00");
  const bookings = [
    { id: "a", status: "confirmed", start_date: "2026-12-02T11:00:00", end_date: "2026-12-05T11:00:00", vehicle_name: "Car A" },
    { id: "b", status: "confirmed", start_date: "2026-12-09T10:00:00", end_date: "2026-12-10T10:00:00", vehicle_name: "Car B" },
    { id: "c", status: "cancelled", start_date: "2026-12-02T12:00:00", end_date: "2026-12-03T12:00:00", vehicle_name: "Car C" },
  ];

  it("lists the moves in the window", () => {
    expect(upcomingMoves(bookings, now, horizon).map((m) => m.id)).toEqual(["a-pu"]);
  });

  it("lists the next moves after the window when it is empty, soonest first", () => {
    expect(upcomingMoves(bookings, horizon).map((m) => m.id)).toEqual(["a-rt", "b-pu", "b-rt"]);
  });
});

describe("Home tiles (fable-A R4-5, R4-7, opus-A R4-4, opus-A R4-6)", () => {
  const strip = readFileSync("src/components/dashboard/PulseStrip.tsx", "utf8");
  it("go to three columns only at lg, stretch to one height, and never cut a caption", () => {
    expect(strip).toContain("sm:grid-cols-2 lg:grid-cols-3");
    expect(strip).not.toContain("items-start");
    expect(strip).not.toMatch(/text-muted-foreground truncate">\{sub\}/);
  });
  it("draw the revenue change with the shared DeltaChip", () => {
    expect(strip).toContain("<DeltaChip");
    expect(strip).not.toContain("TrendingDown");
  });
  it("Home's money goes through KpiMoney / formatCurrency, no hand-built '$'", () => {
    const rail = readFileSync("src/components/dashboard/widgets/HeroKpiRail.tsx", "utf8");
    expect(rail).toContain("<KpiMoney");
    expect(rail).not.toMatch(/`\$\$\{/);
    const digest = readFileSync("src/components/dashboard/WeeklyDigestCard.tsx", "utf8");
    expect(digest).toContain("<KpiMoney amount={wir.revenue} />");
    expect(digest).not.toContain("formatCurrencyCompact");
    expect(digest).not.toContain("italic");
  });
});

describe("digest advice line (sonnet-A R4-4)", () => {
  it("keeps the advice and drops the clause that restates the week's figure", () => {
    expect(digestAdviceText("Review your fleet pricing — rentals this week brought in $176,318.", false)).toBe(
      "Review your fleet pricing.",
    );
  });
  it("is null when the sentence is only the figure", () => {
    expect(digestAdviceText("Rentals this week brought in $176,318.", false)).toBeNull();
  });
  it("says 'that week' for an old digest, with no date prefix", () => {
    expect(digestAdviceText("Add two cars before this week's event", true)).toBe("Add two cars before that week's event.");
  });
});

describe("cookie banner (sonnet-A R4-5, opus-A R4-9, fable-A R4-9)", () => {
  it("is a named region, and on a phone Reject all and Accept all share a row at equal width", () => {
    localStorage.clear();
    render(<CookieConsentBanner />);
    expect(screen.getByRole("region", { name: "Cookie preferences" })).toBeInTheDocument();
    const reject = screen.getByTestId("cookie-reject-all");
    const accept = screen.getByTestId("cookie-accept-all");
    expect(reject.className).toBe(accept.className);
    expect(accept.className).toContain("w-full");
    expect(reject.parentElement?.className).toContain("grid-cols-2");
    expect(screen.getByTestId("cookie-customize").className).toContain("col-span-2");
  });
});

describe("state badges are one family (fable-B R4-8)", () => {
  it("draws destructive as a tint like success and warning", () => {
    const classes = badgeVariants({ variant: "destructive" });
    expect(classes).toContain("bg-destructive/10");
    expect(classes).toContain("text-destructive-text");
    expect(classes).not.toMatch(/\bbg-destructive\b(?!\/)/);
  });
});

describe("CardTitle heading level (fable-B R4-6)", () => {
  it("is h3 by default and takes another level", () => {
    const { rerender } = render(<CardTitle>Partner payouts</CardTitle>);
    expect(screen.getByRole("heading", { level: 3, name: "Partner payouts" })).toBeInTheDocument();
    rerender(<CardTitle as="h2">Partner payouts</CardTitle>);
    expect(screen.getByRole("heading", { level: 2, name: "Partner payouts" })).toBeInTheDocument();
  });
});

describe("rail icons (opus-A R4-8)", () => {
  it("give Vault and Super Admin different marks", () => {
    const sidebar = readFileSync("src/components/dashboard/DashboardSidebarEnhanced.tsx", "utf8");
    expect(sidebar).toMatch(/id: "vault", name: "Vault", icon: Shield/);
    expect(sidebar).toMatch(/id: "super-admin", name: "Super Admin", icon: Wrench/);
  });
});

describe("Settings section list follows a long section (fable-C F26)", () => {
  it("rests at its place at the top, follows below the header, and stops at the row's end", () => {
    expect(followScrollOffset(200, 88, 2400, 440)).toBe(0);
    expect(followScrollOffset(-500, 88, 2400, 440)).toBe(588);
    expect(followScrollOffset(-5000, 88, 2400, 440)).toBe(1960);
  });
});
