import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { InlineList, joinPresent, presentParts } from "@/components/common/InlineList";
import { ModuleTabs } from "@/components/common/ModuleTabs";
import { SkeletonStatsRow, SkeletonModuleBody } from "@/components/ui/skeleton-specialized";
import { SkeletonMetric } from "@/components/ui/skeleton-card";
import { briefIssueTier, digestCompletedLabel, digestTopActionText, orderBriefIssues } from "@/lib/dashboardHome";
import { CookieConsentBanner } from "@/components/compliance/CookieConsentBanner";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: null } }) }, from: () => ({ insert: async () => ({}) }) },
}));

// Council round 4, area S: shared pieces and the dashboard home.

describe("InlineList: 'a · b' lists", () => {
  it("drops empty parts, so a line never starts with a dot for a missing part", () => {
    expect(presentParts([null, "", false, "AST001", undefined, "Out of service"])).toEqual(["AST001", "Out of service"]);
    expect(joinPresent([null, "AST001", "", "2024"])).toBe("AST001 · 2024");
  });

  it("puts each dot in front of its part, in the body face, inside a clipped row", () => {
    const { container } = render(<InlineList items={[null, <span key="p" className="font-mono">AST001</span>, "Ready"]} />);
    const parts = container.querySelectorAll("[data-inline-list] > span > span");
    expect(parts).toHaveLength(2);
    expect(parts[0].className).toContain("before:content-['·']");
    expect(parts[0].className).toContain("before:font-sans");
    expect((container.firstChild as HTMLElement).className).toContain("overflow-hidden");
  });

  it("renders nothing when every part is empty", () => {
    const { container } = render(<InlineList items={[null, ""]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("ModuleTabs", () => {
  it("shows the full label from 768 px; the short one is for the phone only", () => {
    render(
      <ModuleTabs tabs={[{ id: "m", label: "Maintenance", shortLabel: "Maint." }, { id: "f", label: "Fleet" }]} urlParam={false}>
        <div />
      </ModuleTabs>,
    );
    expect(screen.getByText("Maint.").className).toContain("md:hidden");
    expect(screen.getByText("Maintenance").className).toContain("md:inline");
  });

  it("has no stale 'beside the sidebar a tablet has little more room' rule left", () => {
    const src = readFileSync("src/components/common/ModuleTabs.tsx", "utf8");
    expect(src).not.toContain("little more room");
    expect(src).toContain("hsl(var(--background)) ${solid}px");
  });
});

describe("loading skeletons match the hairline summary row", () => {
  it("draws no card around a figure", () => {
    const { container } = render(<SkeletonMetric />);
    expect(container.querySelector(".rounded-lg.border, [class*='border bg-card']")).toBeNull();
  });
  it("draws the rail's cells with the rail's own layout", () => {
    render(<SkeletonStatsRow count={4} />);
    expect(screen.getByTestId("skeleton-kpi-rail").className).toContain("lg:grid-cols-4");
    render(<SkeletonModuleBody />);
    expect(screen.getByTestId("skeleton-module-body")).toBeInTheDocument();
  });
});

describe("dashboard home", () => {
  it("draws urgent tasks in the critical tier, and one list with the critical tier first", () => {
    expect(briefIssueTier({ id: "urgent-tasks", severity: "medium" })).toBe("critical");
    expect(briefIssueTier({ id: "maintenance", severity: "low" })).toBe("headsup");
    const ordered = orderBriefIssues([
      { id: "pending-confirmations", severity: "medium" as const },
      { id: "overdue-tasks", severity: "high" as const },
      { id: "urgent-tasks", severity: "medium" as const },
    ]);
    expect(ordered.map((i) => i.id)).toEqual(["overdue-tasks", "urgent-tasks", "pending-confirmations"]);
  });

  it("an old digest's advice names its dates and never says 'this week'", () => {
    const text = "Review your fleet pricing — rentals this week brought in $176,318.";
    expect(digestTopActionText(text, false, "Nov 9 – 16, 2026")).toBe(text);
    const stale = digestTopActionText(text, true, "Nov 9 – 16, 2026");
    expect(stale).toBe("Nov 9 – 16, 2026: Review your fleet pricing — rentals that week brought in $176,318.");
    expect(stale).not.toMatch(/this week/i);
    expect(digestTopActionText("", true, null)).toBeNull();
  });

  it("labels the digest's bookings figure as completed bookings", () => {
    expect(digestCompletedLabel(0)).toBe("0 completed");
  });

  it("has no AI summary sentence on Home, and the Jump-to tiles are for the phone only", () => {
    const brief = readFileSync("src/components/dashboard/DailyBriefCard.tsx", "utf8");
    expect(brief).not.toContain("daily-brief-narrative");
    expect(brief).toContain("MODULE_TITLE_CLASS");
    const overview = readFileSync("src/components/dashboard/DashboardOverviewEnhanced.tsx", "utf8");
    expect(overview).toMatch(/className="md:hidden"[^>]*>\s*<QuickJumpTiles/);
  });

  // Owner, 2026-12-03: the panels are cards again (ownerFeedbackHomeCards.test.ts).
  it("draws the pulse strip three across from lg, with one empty phrase", () => {
    const strip = readFileSync("src/components/dashboard/PulseStrip.tsx", "utf8");
    expect(strip).not.toContain("Nothing on the horizon");
    expect(strip).not.toContain("Quiet stretch ahead");
    expect(strip).toContain("lg:grid-cols-3");
  });
});

describe("cookie banner", () => {
  it("gives Reject all and Accept all the same weight, 40 px below lg; Customize is quieter", () => {
    localStorage.clear();
    render(<CookieConsentBanner />);
    const reject = screen.getByTestId("cookie-reject-all");
    const accept = screen.getByTestId("cookie-accept-all");
    expect(reject.className).toBe(accept.className);
    expect(accept.className).toContain("h-10");
    expect(accept.className).toContain("lg:h-9");
    expect(screen.getByTestId("cookie-customize").className).not.toBe(accept.className);
  });
});

describe("shared CSS utilities", () => {
  it("defines the inline link hit area and the row title in index.css", () => {
    const css = readFileSync("src/index.css", "utf8");
    expect(css).toContain(".link-hit::after");
    expect(css).toContain(".row-title");
  });
});
