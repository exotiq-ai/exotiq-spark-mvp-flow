import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { HOME_CARD, HOME_CARD_BUTTON } from "@/lib/homeSurface";

// Owner, 2026-12-03: "Try cards on Home." The flat bands (hairlines on the page, no surfaces) read as dull;
// each section now sits on a card with the shared edge and lift.

const read = (file: string) => readFileSync(file, "utf8");

describe("Home cards", () => {
  it("share one surface: white, an edge, a rounded corner and the card shadow", () => {
    expect(HOME_CARD.split(" ")).toEqual(expect.arrayContaining(["rounded-xl", "border", "bg-card", "shadow-card"]));
    expect(HOME_CARD_BUTTON).toContain("hover:border-foreground/25");
    expect(HOME_CARD_BUTTON).toContain("focus-visible:ring-2");
  });

  it("put the summary row, the list of what needs you and the week row on cards", () => {
    const brief = read("src/components/dashboard/DailyBriefCard.tsx");
    expect(brief).toMatch(/className=\{cn\(HOME_CARD, [^)]*\)\}>\s*<HeroKpiRail/);
    expect(brief).toMatch(/<div className=\{cn\(HOME_CARD, "overflow-hidden"\)\}[^>]*>\s*\{ordered\.length > 0/);
    expect(brief).toMatch(/stripClassName=/);
  });

  it("draws the three panels as three cards with gaps, not one ruled band", () => {
    const strip = read("src/components/dashboard/PulseStrip.tsx");
    expect(strip).toContain("HOME_CARD");
    expect(strip).toContain("HOME_CARD_BUTTON");
    expect(strip).not.toContain("border-y border-border/60");
    expect(strip).toMatch(/grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3/);
  });

  it("puts Recent activity and the phone's jump tiles on cards", () => {
    expect(read("src/components/dashboard/widgets/LiveActivityStrip.tsx")).toContain("HOME_CARD");
    const tiles = read("src/components/dashboard/widgets/QuickJumpTiles.tsx");
    expect(tiles).toContain("HOME_CARD");
    expect(tiles).not.toContain("bg-card/40");
  });

  it("draws the Today / This week switch's chosen side white on the toned page", () => {
    const brief = read("src/components/dashboard/DailyBriefCard.tsx");
    expect(brief).toContain('? "bg-card text-foreground shadow-sm"');
    expect(brief).not.toContain('? "bg-background text-foreground shadow-sm"');
  });
});
