import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ModuleTabs } from "@/components/common/ModuleTabs";
import { kpiCellLayout } from "@/components/common/KpiRail";
import { OPERATOR_CANVAS_CLASS, useOperatorCanvas } from "@/hooks/useOperatorCanvas";

/**
 * Council round 14, area T: the light theme's grey canvas (--page) and the pieces written for a white page.
 * - A neutral fill (`muted`) is a visible step below the page, so skeletons, neutral pills, avatar discs,
 *   progress and segmented tracks and row hovers show on the canvas as well as on a white card.
 * - Module lists that sit straight on the canvas draw full-strength dividers; `/60` only inside a white card.
 *   Round 16 (owner, 2026-12-03): a module's working lists moved onto cards (Pulse → Happening now, Vault, MotorIQ
 *   "Your cars", FleetCopilot → Insights; src/test/council16C1Cards.test.tsx and the council16C2 Vault tests). What
 *   still sits on the canvas keeps the full rules: the figures row, the rule under it, and the remaining page lists.
 * - The tab bar's edge cue, the scrollbar gutter and the overscroll area are the page colour, not white.
 */

const root = resolve(__dirname, "../..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const css = read("src/index.css");

type Hsl = [number, number, number];
const block = (selector: ":root" | ".dark") => {
  const start = css.indexOf(`${selector} {`);
  return css.slice(start, css.indexOf("\n  }", start));
};
const token = (selector: ":root" | ".dark", name: string): Hsl => {
  const m = block(selector).match(new RegExp(`--${name}:\\s*([\\d.]+)\\s+([\\d.]+)%\\s+([\\d.]+)%\\s*;`));
  if (!m) throw new Error(`--${name} not found in ${selector}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};
const toRgb = ([h, s, l]: Hsl): [number, number, number] => {
  const sat = s / 100;
  const light = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
};
const luminance = (hsl: Hsl) => {
  const [r, g, b] = toRgb(hsl).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Hsl, b: Hsl) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("muted is a neutral ground you can see on the canvas (sonnet-C R13-1, fable-C R13-1..3, opus-B R13-2)", () => {
  it("light: muted sits a visible step below the page and a white card", () => {
    const page = token(":root", "page");
    const muted = token(":root", "muted");
    expect(page[2] - muted[2]).toBeGreaterThanOrEqual(3);
    // The step it had on the old white page (1.10:1), now against the grey page; more on a white card.
    expect(contrast(muted, page)).toBeGreaterThanOrEqual(1.09);
    expect(contrast(muted, token(":root", "card"))).toBeGreaterThanOrEqual(1.15);
  });

  it("light: muted words stay at 4.5:1 on muted, on the page and on a card", () => {
    const words = token(":root", "muted-foreground");
    for (const surface of ["muted", "page", "card", "background"]) {
      expect(contrast(words, token(":root", surface)), surface).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("dark: unchanged, and still a step off the page and a card", () => {
    expect(token(".dark", "muted")).toEqual([220, 13, 18]);
    expect(contrast(token(".dark", "muted"), token(".dark", "page"))).toBeGreaterThanOrEqual(1.09);
    expect(contrast(token(".dark", "muted"), token(".dark", "card"))).toBeGreaterThanOrEqual(1.09);
  });

  it("the shared neutral fills draw on muted (so the token change reaches each of them)", () => {
    const { getByTestId, getByText } = render(
      <>
        <Skeleton data-testid="skeleton" />
        <Badge variant="neutral">Default</Badge>
        <Badge variant="secondary">Tag</Badge>
        <Progress data-testid="progress" value={0} />
        <Avatar>
          <AvatarFallback data-testid="fallback">AT</AvatarFallback>
        </Avatar>
        <Tabs defaultValue="a">
          <TabsList data-testid="track">
            <TabsTrigger value="a">Logged</TabsTrigger>
            <TabsTrigger value="b">Recurring</TabsTrigger>
          </TabsList>
        </Tabs>
      </>,
    );
    const classes = (el: HTMLElement) => el.className.split(/\s+/);
    expect(classes(getByTestId("skeleton"))).toContain("bg-muted");
    expect(classes(getByText("Default"))).toContain("bg-muted");
    expect(classes(getByText("Tag"))).toContain("bg-muted");
    expect(classes(getByTestId("progress"))).toContain("bg-muted");
    expect(classes(getByTestId("track"))).toContain("bg-muted");
    // Radix shows the fallback only once the image has failed or is absent.
    expect(classes(getByTestId("fallback"))).toContain("bg-muted");
  });
});

describe("rows on the canvas hover on the full muted fill (fable-B R13-3, opus-B R13-2, sonnet-B F2)", () => {
  // Round 16: Pulse's, FleetCopilot's and MotorIQ's rows moved into cards (checked below); Photos stays on the page.
  const pageRows = ["src/components/photos/PhotoHubTab.tsx"];
  // Round 15 (fable-B R14-1): the full-width rows take the one recipe, CANVAS_ROW_HOVER (src/lib/canvasRow.ts).
  it("the shared row recipe hovers on the full muted fill", () => {
    const recipe = read("src/lib/canvasRow.ts");
    expect(recipe).toContain("hover:bg-muted");
    expect(recipe).not.toMatch(/hover:bg-muted\/\d+/);
  });
  it.each(pageRows)("%s: hover:bg-muted (or the shared recipe), never a fraction of it", (file) => {
    const src = read(file);
    expect(src).toMatch(/hover:bg-muted\b|CANVAS_ROW_HOVER/);
    expect(src).not.toMatch(/hover:bg-muted\/\d+/);
  });

  // What replaced them (round 16): rows in a card run edge to edge on it and hover on the card's width.
  const cardRows = [
    "src/components/dashboard/pulse/FleetStatusRows.tsx",
    "src/components/dashboard/pulse/VehiclesOutNow.tsx",
    "src/components/dashboard/pulse/NextFourHours.tsx",
    "src/components/dashboard/CoreEnhanced.tsx",
    "src/components/motoriq/MotorIQOverview.tsx",
  ];
  it.each(cardRows)("%s: rows now in a card take the card's row, not the canvas overhang", (file) => {
    const src = read(file);
    expect(src).toContain("SECTION_CARD_ROW_BUTTON");
    expect(src).not.toContain("CANVAS_ROW_HOVER");
    expect(src).not.toMatch(/-m[lrx]-2\b/);
  });
});

describe("list dividers on the canvas are full strength (fable-B R13-4, sonnet-B F1)", () => {
  // Round 16: the module lists of Pulse, Vault, MotorIQ "Your cars" and FleetCopilot moved onto cards (their soft
  // hairlines are the card's second level, checked in the council16 tests). These files still draw only page rules.
  const pageLists = [
    "src/components/dashboard/pulse/HappeningNow.tsx",
    "src/components/photos/PhotoHubTab.tsx",
    // Round 15 (opus-B R14-2, fable-B R13-4): the Rari divider, Margin's net line.
    "src/components/rari/RariVoiceInterface.tsx",
    "src/components/margin/MarginOverview.tsx",
  ];
  it.each(pageLists)("%s: no softened divider", (file) => {
    expect(read(file)).not.toMatch(/(?:border|divide)-border\/\d+/);
  });

  it("modules whose lists moved onto cards keep full rules for what stays on the page (round 16)", () => {
    // The rule under the day's figures on Pulse, and under the figures on FleetCopilot and MotorIQ.
    expect(read("src/components/dashboard/pulse/HappeningNow.tsx")).toContain('className="border-b border-border pb-4"');
    expect(read("src/components/dashboard/CoreEnhanced.tsx")).toMatch(/label="Fleet right now" items=\{fleetFigures\} className="border-b border-border pb-4"/);
    const motoriq = read("src/components/motoriq/MotorIQOverview.tsx");
    expect(motoriq).toMatch(/label="Key numbers"\s+className="border-b border-border pb-4"/);
    // MotorIQ's attention prose stays on the page with the full rules; the cars' card has the soft ones.
    expect(motoriq).toContain('<ol className="divide-y divide-border border-y border-border">');
    expect(motoriq.match(/(?:border|divide)-border\/\d+/g)).toEqual(["border-border/60"]);
    // Pulse's and FleetCopilot's lists draw their rules from the shared card list, never a literal page rule.
    for (const file of [
      "src/components/dashboard/pulse/FleetStatusRows.tsx",
      "src/components/dashboard/pulse/VehiclesOutNow.tsx",
      "src/components/dashboard/pulse/NextFourHours.tsx",
      "src/components/dashboard/CoreEnhanced.tsx",
    ]) {
      const src = read(file);
      expect(src, file).toContain("<ul className={SECTION_CARD_LIST}>");
      expect(src, file).not.toContain("divide-y divide-border border-");
    }
  });

  it("files that also hold a white card: the page rules are full, the card's own stays soft (opus-B R14-2, R14-7)", () => {
    // Margin → Payouts: the summary rail on the page; the table below it is in a card.
    expect(read("src/components/margin/PartnerPayoutsTab.tsx")).toMatch(/label="Partner payout totals"\s+className="border-b border-border pb-4"/);
    // Demand forecast: every list and strip on the page is full; the one soft rule is inside the outlook card.
    const forecast = read("src/components/dashboard/EventImpactOverview.tsx");
    expect(forecast.match(/(?:border|divide)-border\/\d+/g)).toEqual(["border-border/60"]);
    expect(forecast).toContain('<div className="mt-3 space-y-0.5 border-t border-border/60 pt-3 text-sm text-muted-foreground">');
    // The module-body skeleton stands in for a list on the page.
    const skeletons = read("src/components/ui/skeleton-specialized.tsx");
    const body = skeletons.slice(skeletons.indexOf("export const SkeletonModuleBody"), skeletons.indexOf("// Alert Card skeleton"));
    expect(body).toContain('<div className="divide-y divide-border border-y border-border">');
    expect(body).not.toMatch(/(?:border|divide)-border\/\d+/);
  });

  it("keeps the softer divider inside a white card", () => {
    expect(read("src/components/dashboard/pulse/AttentionRequiredTab.tsx")).toContain("divide-y divide-border/60");
    expect(read("src/components/motoriq/OutcomesCard.tsx")).toContain("divide-y divide-border/60");
    expect(read("src/components/motoriq/PricingEngineCard.tsx")).toContain("divide-y divide-border/60 rounded-xl border bg-card");
  });

  it("the summary row's own rules are the full edge", () => {
    for (const [index, count] of [[0, 4], [2, 4], [1, 3], [4, 5]]) {
      const classes = kpiCellLayout(index, count).split(/\s+/);
      expect(classes).toContain("border-border");
      expect(classes.some((c) => /^border-border\/\d+$/.test(c))).toBe(false);
    }
  });
});

describe("MotorIQ's Price vs. utilization box is a white surface (opus-B R13-5)", () => {
  it("has the card fill as well as the edge", () => {
    expect(read("src/components/motoriq/MotorIQOverview.tsx")).toContain(
      '<Collapsible open={chartOpen} onOpenChange={setChartOpen} className="rounded-xl border bg-card">',
    );
  });
});

describe("the tab bar's edge cue is the page colour (fable-B R13-1, opus-B R13-3)", () => {
  it("paints --page, never --background, behind the lg arrow", () => {
    const original = {
      scrollWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollWidth"),
      clientWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth"),
    };
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get: () => 900 });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 700 });
    const originalScrollTo = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = vi.fn() as unknown as typeof HTMLElement.prototype.scrollTo;
    try {
      const { getByTestId } = render(
        <ModuleTabs
          variant="scroll"
          urlParam={false}
          tabs={["Per-vehicle P&L", "Expenses", "Review", "Partners", "Payouts", "Deposits"].map((label) => ({ id: label, label }))}
        >
          <div />
        </ModuleTabs>,
      );
      const style = getByTestId("module-tabs-edge-end").getAttribute("style") ?? "";
      expect(style).toContain("var(--page)");
      expect(style).not.toContain("var(--background)");
    } finally {
      HTMLElement.prototype.scrollTo = originalScrollTo;
      if (original.scrollWidth) Object.defineProperty(HTMLElement.prototype, "scrollWidth", original.scrollWidth);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
      if (original.clientWidth) Object.defineProperty(HTMLElement.prototype, "clientWidth", original.clientWidth);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    }
  });
});

describe("the root is the canvas while the operator shell is mounted (fable-A R13-3, opus-C R13-5)", () => {
  const Shell = () => {
    useOperatorCanvas();
    return null;
  };

  it("adds the class to <html> on mount and removes it on unmount", () => {
    const html = document.documentElement;
    expect(html.classList.contains(OPERATOR_CANVAS_CLASS)).toBe(false);
    const view = render(<Shell />);
    expect(html.classList.contains(OPERATOR_CANVAS_CLASS)).toBe(true);
    view.unmount();
    expect(html.classList.contains(OPERATOR_CANVAS_CLASS)).toBe(false);
  });

  it("is used by the operator shell and paints the root and body in --page", () => {
    expect(read("src/pages/Dashboard.tsx")).toContain("useOperatorCanvas();");
    expect(css).toMatch(new RegExp(`html\\.${OPERATOR_CANVAS_CLASS},\\s*html\\.${OPERATOR_CANVAS_CLASS} body \\{\\s*background-color: hsl\\(var\\(--page\\)\\);`));
  });
});

describe("the team logo has a light plate in the dark header only (sonnet-A R13-2, fable-A R13-4, opus-A R13-7)", () => {
  it("draws the plate under dark: and leaves the light theme as it was", () => {
    const header = read("src/components/dashboard/DashboardHeader.tsx");
    const img = header.slice(header.indexOf("src={currentTeam.logo_url}"), header.indexOf("/>", header.indexOf("src={currentTeam.logo_url}")));
    expect(img).toContain("dark:bg-logo-plate");
    expect(img).toContain("dark:rounded-md");
    expect(img).not.toMatch(/(?:^|\s|")bg-/);
    expect(img).not.toContain("bg-white");
  });

  it("the plate is a white token in both themes, exposed to Tailwind", () => {
    expect(token(":root", "logo-plate")).toEqual([0, 0, 100]);
    expect(token(".dark", "logo-plate")).toEqual([0, 0, 100]);
    expect(read("tailwind.config.ts")).toMatch(/'logo-plate': 'hsl\(var\(--logo-plate\)\)'/);
  });
});
