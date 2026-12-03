import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { edgeCovers, TAB_EDGE_CUE } from "@/lib/moduleTabParam";
import { badgeVariants } from "@/components/ui/badge";

/**
 * Round 6, shared pieces: the scrolling tab row never leaves a cut tab beside its edge arrow, the
 * switch's off track is visible on the page, and the attention badge has an opaque form for photos.
 */

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("scrolling tab row: the edge cue covers a cut tab whole", () => {
  // Five 100 px tabs in a 320 px window.
  const tabs = [0, 100, 200, 300, 400].map((left) => ({ left, right: left + 100 }));

  it("is the plain cue width when no tab sits under it", () => {
    // Window 56..444: tab boundaries fall exactly on the inner edge of each 44 px cue.
    expect(edgeCovers(tabs, 56, 444, { start: true, end: true })).toEqual({ start: TAB_EDGE_CUE, end: TAB_EDGE_CUE });
  });

  it("grows to hide the whole of a tab cut by the right edge ('Billin')", () => {
    // Window 0..350: tab 300-400 is half in view; the cue covers it from its left edge.
    expect(edgeCovers(tabs, 0, 350, { start: false, end: true })).toEqual({ start: 0, end: 50 });
    // Window 0..330: tab 300-400 shows 30 px and tab 200-300 runs under the 44 px cue, so both go.
    expect(edgeCovers(tabs, 0, 330, { start: false, end: true }).end).toBe(130);
  });

  it("grows to hide the whole of a tab cut by the left edge ('.ocations')", () => {
    // Window 150..470: tab 100-200 shows its last 50 px; the cue covers up to its right edge.
    expect(edgeCovers(tabs, 150, 470, { start: true, end: true }).start).toBe(50);
  });

  it("never grows past half the row; a very wide tab keeps the plain cue", () => {
    const wide = [{ left: 0, right: 600 }];
    expect(edgeCovers(wide, 100, 420, { start: true, end: true })).toEqual({ start: TAB_EDGE_CUE, end: TAB_EDGE_CUE });
  });

  it("is zero on an edge with nothing more", () => {
    expect(edgeCovers(tabs, 0, 500, { start: false, end: false })).toEqual({ start: 0, end: 0 });
  });

  it("snaps the row to tab starts clear of the cue", () => {
    const src = read("src/components/common/ModuleTabs.tsx");
    expect(src).toMatch(/snap-x/);
    expect(src).toMatch(/scroll-px-11/);
    expect(src).toMatch(/snap-start/);
  });
});

// ---- token contrast (same maths as the palette test) ----
type Hsl = [number, number, number];
const css = read("src/index.css");
function tokens(selector: ":root" | ".dark"): Record<string, Hsl> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("\n  }", start));
  const out: Record<string, Hsl> = {};
  for (const m of body.matchAll(/--([a-z0-9-]+):\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*;/g)) {
    out[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return out;
}
function lum([h, s, l]: Hsl): number {
  const sat = s / 100;
  const li = l / 100;
  const c = (1 - Math.abs(2 * li - 1)) * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = li - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r + m) + 0.7152 * lin(g + m) + 0.0722 * lin(b + m);
}
function contrast(a: Hsl, b: Hsl): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const themes = [
  ["light", tokens(":root")],
  ["dark", tokens(".dark")],
] as const;

describe("switch: the off track is a visible control, not a disabled one", () => {
  it.each(themes)("%s: the off track clears 3:1 on the page, a card and a muted surface", (_n, t) => {
    expect(t["switch-off"]).toBeDefined();
    for (const surface of ["background", "card", "muted"] as const) {
      expect(contrast(t["switch-off"], t[surface])).toBeGreaterThanOrEqual(3);
    }
  });

  it("the shared Switch has a 40 px touch target below lg (fable-C R5-6)", () => {
    expect(read("src/components/ui/switch.tsx")).toContain("before:absolute before:-inset-y-2 before:inset-x-0 lg:before:hidden");
  });

  it("the shared Switch uses the off-track token", () => {
    expect(read("src/components/ui/switch.tsx")).toMatch(/data-\[state=unchecked\]:bg-switch-off/);
    expect(read("tailwind.config.ts")).toMatch(/'switch-off': 'hsl\(var\(--switch-off\)\)'/);
  });
});

describe("badge over a photo", () => {
  it("has an opaque attention variant", () => {
    const cls = badgeVariants({ variant: "destructiveOnPhoto" });
    expect(cls).toMatch(/\bbg-background\b/);
    expect(cls).not.toMatch(/bg-[a-z-]+\/\d+/);
    expect(cls).toMatch(/text-destructive-text/);
  });

  it.each(themes)("%s: its words clear 4.5:1 on the opaque ground", (_n, t) => {
    expect(contrast(t["destructive-text"], t.background)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the neutral badge's words above 4.5:1 (foreground at 70 %, not muted-foreground)", () => {
    expect(badgeVariants({ variant: "neutral" })).toMatch(/text-foreground\/70/);
  });

  it("is documented first in the design system's badge section", () => {
    const doc = read("DESIGN_SYSTEM.md");
    const section = doc.slice(doc.indexOf("## Badges"));
    expect(section.split("\n").slice(0, 4).join("\n")).toMatch(/destructiveOnPhoto/);
  });
});

describe("section headings", () => {
  it("documents one section-heading size", () => {
    expect(read("src/index.css")).toMatch(/\.section-title \{\s*@apply text-base font-semibold;/);
    expect(read("DESIGN_SYSTEM.md")).toMatch(/Section title \(h2\):\*\* one size[\s\S]{0,80}`\.section-title`/);
  });
});
