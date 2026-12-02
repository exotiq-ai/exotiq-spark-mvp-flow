import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

/**
 * The palette contract, checked with numbers: Gulf Blue is the primary, Performance Orange the one
 * accent, and every pairing that carries words clears WCAG AA (4.5:1). Reads the tokens straight
 * from src/index.css, so a later edit that breaks a pairing fails here.
 */

const root = path.resolve(__dirname, "../..");
const css = readFileSync(path.join(root, "src/index.css"), "utf8");
const tailwindConfig = readFileSync(path.join(root, "tailwind.config.ts"), "utf8");

type Hsl = [number, number, number];
type Rgb = [number, number, number];

function block(selector: ":root" | ".dark"): string {
  const start = css.indexOf(`${selector} {`);
  expect(start).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("\n  }", start));
}

function tokens(selector: ":root" | ".dark"): Record<string, Hsl> {
  const out: Record<string, Hsl> = {};
  const pattern = /--([a-z0-9-]+):\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*;/g;
  for (const m of block(selector).matchAll(pattern)) {
    out[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return out;
}

function toRgb([h, s, l]: Hsl): Rgb {
  const sat = s / 100;
  const light = l / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = light - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m];
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Hsl, b: Hsl): number {
  const [hi, lo] = [luminance(toRgb(a)), luminance(toRgb(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const WHITE: Hsl = [0, 0, 100];
const light = tokens(":root");
const dark = tokens(".dark");
const themes = [
  ["light", light],
  ["dark", dark],
] as const;

describe("palette contract: Gulf Blue primary, one orange accent", () => {
  it("uses Gulf Blue #0B3D91 as the light primary and Performance Orange as the accent in both themes", () => {
    expect(light.primary).toEqual([218, 86, 31]);
    expect(light.accent).toEqual([16, 100, 60]);
    expect(dark.accent).toEqual([16, 100, 60]);
  });

  it.each(themes)("%s: white text on a primary button clears 4.5:1", (_name, t) => {
    expect(t["primary-foreground"]).toEqual(WHITE);
    expect(contrast(t["primary-foreground"], t.primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["primary-foreground"], t["primary-dark"])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(themes)("%s: the accent's foreground is near-black, because white on this orange fails", (_name, t) => {
    expect(contrast(WHITE, t.accent)).toBeLessThan(4.5);
    expect(contrast(t["accent-foreground"], t.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(themes)("%s: orange and Gulf Blue as words clear 4.5:1 on the page, a card and a muted surface", (_name, t) => {
    for (const text of ["accent-text", "primary-text"] as const) {
      for (const surface of ["background", "card", "popover", "muted"] as const) {
        expect(contrast(t[text], t[surface]), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it.each(themes)("%s: the focus ring is visible (3:1) against the page and a card", (_name, t) => {
    expect(contrast(t.ring, t.background)).toBeGreaterThanOrEqual(3);
    expect(contrast(t.ring, t.card)).toBeGreaterThanOrEqual(3);
    expect(contrast(t["sidebar-ring"], t.background)).toBeGreaterThanOrEqual(3);
  });

  it.each(themes)("%s: dark text on a warning fill is readable", (_name, t) => {
    expect(contrast(t["warning-foreground"], t.warning)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(themes)("%s: no purple or violet is left in any token", (_name, t) => {
    const purple = Object.entries(t).filter(([, [h, s]]) => h >= 240 && h <= 320 && s > 20);
    expect(purple).toEqual([]);
  });

  it.each(themes)("%s: the chart series start with Gulf Blue and keep orange for one highlight", (_name, t) => {
    const orange = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"].filter((k) => t[k][0] < 40 && t[k][1] > 50);
    expect(orange).toEqual(["chart-4"]);
    expect(t["chart-1"][0]).toBeGreaterThanOrEqual(210);
    expect(t["chart-1"][0]).toBeLessThanOrEqual(222);
  });

  it("keeps every legacy token name defined, in both themes where it was", () => {
    const names = [
      "primary", "primary-foreground", "primary-dark", "primary-light", "accent", "accent-foreground",
      "gulf-blue", "gulf-blue-light", "gulf-blue-dark", "rari-accent", "rari-accent-light", "rari-accent-dark",
      "rari-accent-foreground", "rari-surface", "rari-surface-light", "rari-surface-dark", "performance-orange",
      "ring", "chart-1", "chart-2", "chart-3", "chart-4", "chart-5", "chart-gradient-start",
      "chart-gradient-end", "sidebar-primary", "sidebar-accent", "sidebar-ring",
    ];
    for (const name of names) {
      expect(light[name], `light --${name}`).toBeDefined();
      expect(dark[name], `dark --${name}`).toBeDefined();
    }
  });

  it("names the Rari tokens for what they hold, and keeps the old names only as aliases of them", () => {
    // "rari-teal" held orange and "rari-blue" held grey: the names said the opposite of the values.
    for (const [name, t] of themes) {
      expect(t["rari-accent"][0], `${name} --rari-accent is orange`).toBeLessThan(40);
      expect(t["rari-surface"][1], `${name} --rari-surface is a neutral`).toBeLessThan(20);
    }
    const aliases: Record<string, string> = {
      "rari-teal": "rari-accent",
      "rari-teal-light": "rari-accent-light",
      "rari-teal-dark": "rari-accent-dark",
      "rari-teal-foreground": "rari-accent-foreground",
      "rari-blue": "rari-surface",
      "rari-blue-light": "rari-surface-light",
      "rari-blue-dark": "rari-surface-dark",
    };
    for (const selector of [":root", ".dark"] as const) {
      for (const [old, current] of Object.entries(aliases)) {
        expect(block(selector), `${selector} --${old}`).toContain(`--${old}: var(--${current});`);
      }
    }
    expect(tailwindConfig).toContain("'rari-accent': {");
    expect(tailwindConfig).toContain("'rari-surface': {");
  });

  it("exposes text-accent-text and text-primary-text to Tailwind", () => {
    expect(tailwindConfig).toContain("text: 'hsl(var(--accent-text))'");
    expect(tailwindConfig).toContain("text: 'hsl(var(--primary-text))'");
  });

  it("has no gradient that mixes the brand colours, and no glow animation", () => {
    expect(tailwindConfig).not.toMatch(/gradient-gulf|pulse-glow|breathing-glow|rari-glow/);
    expect(tailwindConfig).not.toMatch(/linear-gradient\([^)]*--accent/);
    expect(css).not.toContain(".gradient-text");
    expect(css).not.toContain("backdrop-blur");
  });
});

describe("shared primitives: orange is never a hover, focus or selected surface", () => {
  const dir = path.join(root, "src/components/ui");
  const files = readdirSync(dir).filter((f) => f.endsWith(".tsx"));

  it("no primitive paints itself with the accent", () => {
    const offenders = files.filter((f) => {
      const source = readFileSync(path.join(dir, f), "utf8");
      // sidebar-accent is a separate, neutral token.
      return /(?<!sidebar-)(?:bg|border|ring)-accent(?!-text)\b/.test(source) || /text-accent-foreground/.test(source);
    });
    expect(offenders).toEqual([]);
  });

  it("no primitive uses a literal palette colour, a blur or a gradient glow", () => {
    const offenders = files.filter((f) => {
      const source = readFileSync(path.join(dir, f), "utf8");
      return /\b(?:purple|violet|indigo|blue|emerald|teal|amber|orange|red|yellow|green)-\d{2,3}\b/.test(source)
        || /backdrop-blur/.test(source);
    });
    expect(offenders).toEqual([]);
  });
});
