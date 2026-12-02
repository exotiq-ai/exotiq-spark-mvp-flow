import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { MODULE_TITLE_CLASS } from "@/components/dashboard/ModuleHeader";

// Council round 3: words ran together in headings below 20 px whatever their tag ("Today'sschedule",
// "Profileinformation", customer names set as h2). The rule is keyed to the size class, not the tag.

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const css = read("src/index.css");

const ruleBody = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  expect(start, `rule "${selector}"`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("}", start));
};

describe("heading tracking", () => {
  it("every heading level starts with no negative tracking and a little word spacing", () => {
    const body = ruleBody("  h1, h2, h3, h4, h5, h6");
    expect(body).toContain("--heading-tracking: 0em;");
    expect(body).toContain("--heading-word-spacing: 0.08em;");
    expect(body).toContain("letter-spacing: var(--heading-tracking);");
    expect(body).toContain("word-spacing: var(--heading-word-spacing);");
    expect(body).not.toMatch(/letter-spacing:\s*-/);
  });

  it("has no rule left that is keyed to the tag (the old h3–h6 exception)", () => {
    expect(css).not.toMatch(/\n\s*h3, h4, h5, h6 \{/);
  });

  it("only an explicitly large heading (text-2xl and up) takes the tight display tracking", () => {
    const selector =
      ":is(h1, h2, h3, h4, h5, h6):is(.text-2xl, .text-3xl, .text-4xl, .text-5xl, .text-6xl, .text-7xl, .text-8xl, .text-9xl)";
    // The selector names the large sizes and nothing smaller.
    expect(ruleBody(selector)).toContain("--heading-tracking: -0.02em;");
  });

  it("a responsive size class switches the tracking at its breakpoint, both ways", () => {
    for (const [prefix, px] of [["sm", 640], ["md", 768], ["lg", 1024], ["xl", 1280]] as const) {
      const start = css.indexOf(`@media (min-width: ${px}px) {\n  :is(h1, h2, h3, h4, h5, h6):is(.${prefix}\\:text-xs`);
      expect(start, `${prefix} block`).toBeGreaterThan(-1);
      const blockText = css.slice(start, css.indexOf("\n}\n", start));
      expect(blockText).toContain(`.${prefix}\\:text-xl) {\n    --heading-tracking: 0em;`);
      expect(blockText).toContain(`.${prefix}\\:text-2xl, .${prefix}\\:text-3xl`);
      expect(blockText).toContain("--heading-tracking: -0.02em;");
    }
  });

  it("tracking-tight cannot tighten a small heading", () => {
    expect(css).toContain(
      ':is(h1, h2, h3, h4, h5, h6).tracking-tight:not([class*="text-["]) {\n  letter-spacing: calc(-0.025em * var(--heading-tight, 0));',
    );
  });

  it("keeps the size-keyed rules outside Tailwind's layers, which would rewrite them", () => {
    const tail = css.slice(css.lastIndexOf("   Heading tracking by size\n"));
    expect(tail.length).toBeGreaterThan(100);
    expect(tail).toContain(":is(h1, h2, h3, h4, h5, h6):is(.text-2xl");
    expect(tail).not.toMatch(/@layer\s+[a-z]+\s*\{/);
  });

  it("the page title is small on a phone and large from md, so it is tight only from md", () => {
    expect(MODULE_TITLE_CLASS.split(/\s+/)).toEqual(expect.arrayContaining(["text-xl", "md:text-2xl"]));
  });

  it("the one-off patches the rule replaces are gone", () => {
    for (const file of [
      "src/components/dashboard/DailyBriefCard.tsx",
      "src/components/dashboard/DashboardOverviewEnhanced.tsx",
      "src/components/dashboard/widgets/QuickJumpTiles.tsx",
      "src/components/dashboard/widgets/LiveActivityStrip.tsx",
    ]) {
      expect(read(file), file).not.toContain("[word-spacing:");
    }
  });
});
