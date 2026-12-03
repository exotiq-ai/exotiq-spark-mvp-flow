import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { HOME_CARD, HOME_CARD_BUTTON } from "@/lib/homeSurface";

// Owner, 2026-12-03: "Try cards on Home." The flat bands (hairlines on the page, no surfaces) read as dull;
// each section now sits on a card with the shared edge and lift.

const read = (file: string) => readFileSync(file, "utf8");

describe("Home cards", () => {
  it("share one surface: white, an edge and a rounded corner, no shadow (one elevation device)", () => {
    expect(HOME_CARD.split(" ")).toEqual(expect.arrayContaining(["rounded-xl", "border", "bg-card"]));
    expect(HOME_CARD).not.toMatch(/shadow/);
    expect(HOME_CARD_BUTTON).toContain("hover:border-foreground/25");
    expect(HOME_CARD_BUTTON).toContain("focus-visible:ring-offset-page");
  });

  it("leaves the figures on the page and puts what needs you, with last week's line, on one card", () => {
    const brief = read("src/components/dashboard/DailyBriefCard.tsx");
    expect(brief).not.toMatch(/HOME_CARD[^>]*>\s*<HeroKpiRail/);
    expect(brief).toMatch(/<div className=\{cn\(HOME_CARD, "overflow-hidden"\)\}[^>]*>\s*\{ordered\.length > 0/);
    expect(brief).toContain("footer={weekRow}");
    expect(brief).toContain("{footer}");
  });

  it("draws the three panels as three cards with gaps, not one ruled band", () => {
    const strip = read("src/components/dashboard/PulseStrip.tsx");
    expect(strip).toContain("HOME_CARD");
    expect(strip).toContain("HOME_CARD_BUTTON");
    expect(strip).not.toContain("border-y border-border/60");
    expect(strip).toMatch(/grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3/);
  });

  it("puts Recent activity on a card and the phone's Jump to as rows in one card, not four tiles", () => {
    expect(read("src/components/dashboard/widgets/LiveActivityStrip.tsx")).toContain("HOME_CARD");
    const tiles = read("src/components/dashboard/widgets/QuickJumpTiles.tsx");
    expect(tiles).toMatch(/<ul className=\{cn\(HOME_CARD, "overflow-hidden divide-y divide-border\/60"\)\}>/);
    expect(tiles).not.toContain("grid grid-cols-2");
  });

  it("uses one 24 px gap between Home's sections", () => {
    expect(read("src/components/dashboard/DashboardOverviewEnhanced.tsx")).toContain('<div className="space-y-6 pb-6 md:pb-24">');
    expect(read("src/components/dashboard/DailyBriefCard.tsx")).toContain('<section className="space-y-6" aria-label="Daily brief">');
  });
});
