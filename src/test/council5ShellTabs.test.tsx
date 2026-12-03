import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { ModuleTabs } from "@/components/common/ModuleTabs";
import { tabLabelIsCut } from "@/lib/moduleTabParam";
import { KpiRail } from "@/components/common/KpiRail";
import { showPhoneFab } from "@/lib/phoneNav";

// Council round 5, area S: the tab bar on a tablet, the scroll bar's edge cue, the pressed summary
// cell, and where the phone "+" is drawn.

const MOTORIQ_TABS = [
  { id: "overview", label: "Overview", shortLabel: "Overview" },
  { id: "calendar", label: "Calendar", shortLabel: "Calendar" },
  { id: "pricing", label: "Dynamic pricing", shortLabel: "Pricing" },
  { id: "forecast", label: "Demand forecast", shortLabel: "Forecast" },
];

describe("tabLabelIsCut", () => {
  it("is true only when the label's full width is wider than its box", () => {
    expect(tabLabelIsCut(130, 110)).toBe(true);
    expect(tabLabelIsCut(110, 110)).toBe(false);
    expect(tabLabelIsCut(0, 0)).toBe(false); // hidden (a phone): nothing to measure
  });
});

describe("equal tab bar on a tablet (sonnet-B R4-1, opus-B R4-3, fable-B R4-2)", () => {
  const restore: Array<() => void> = [];
  afterEach(() => restore.splice(0).forEach((undo) => undo()));

  const fakeWidths = (scroll: number, client: number) => {
    const proto = HTMLElement.prototype;
    const sw = Object.getOwnPropertyDescriptor(proto, "scrollWidth");
    const cw = Object.getOwnPropertyDescriptor(proto, "clientWidth");
    Object.defineProperty(proto, "scrollWidth", {
      configurable: true,
      get() {
        return this.getAttribute?.("data-tab-label") === "full" ? scroll : 0;
      },
    });
    Object.defineProperty(proto, "clientWidth", {
      configurable: true,
      get() {
        return this.getAttribute?.("data-tab-label") === "full" ? client : 600;
      },
    });
    restore.push(() => {
      if (sw) Object.defineProperty(proto, "scrollWidth", sw);
      if (cw) Object.defineProperty(proto, "clientWidth", cw);
    });
  };

  it("shows the short labels until lg when a full label is cut in its column", () => {
    fakeWidths(140, 110);
    render(
      <ModuleTabs tabs={MOTORIQ_TABS} urlParam={false}>
        <div />
      </ModuleTabs>,
    );
    expect(screen.getByRole("tablist")).toHaveAttribute("data-compact");
    expect(screen.getByText("Forecast").className).toContain("lg:hidden");
    expect(screen.getByText("Forecast").className).not.toContain("md:hidden");
    expect(screen.getByText("Demand forecast").className).toContain("lg:inline");
  });

  it("keeps the full labels from md when they fit", () => {
    fakeWidths(100, 110);
    render(
      <ModuleTabs tabs={MOTORIQ_TABS} urlParam={false}>
        <div />
      </ModuleTabs>,
    );
    expect(screen.getByRole("tablist")).not.toHaveAttribute("data-compact");
    expect(screen.getByText("Demand forecast").className).toContain("md:inline");
  });
});

describe("scroll tab bar edge cue (fable-A R4-8)", () => {
  it("is a 40 px solid ground with at most a 4 px fade, so no half-faded tab sits beside the chevron", () => {
    const src = readFileSync("src/components/common/ModuleTabs.tsx", "utf8");
    expect(src).not.toContain(" w-14 ");
    // Round 6: the solid part is at least TAB_EDGE_CUE (44 px) and grows over a cut tab (edgeCovers).
    expect(src).toContain("Math.max(width, TAB_EDGE_CUE)");
    expect(src).toContain("width: solid + 4");
  });
});

describe("Team Hub tab labels (fable-C R4-9)", () => {
  it("are sentence case", () => {
    const src = readFileSync("src/components/dashboard/TeamHub.tsx", "utf8");
    expect(src).toContain('label: "Audit log"');
    expect(src).not.toContain("Audit Log");
  });
});

describe("pressed summary cell (fable-A R4-6)", () => {
  it("draws no tinted block that would sit flush against the figure", () => {
    render(
      <KpiRail
        label="Payment totals"
        items={[
          { key: "outstanding", label: "Outstanding", value: "$4,250", onClick: () => {}, pressed: true },
          { key: "overdue", label: "Overdue", value: "$900", onClick: () => {}, pressed: false },
        ]}
      />,
    );
    const pressed = screen.getByRole("button", { name: /^Outstanding/ });
    expect(pressed).toHaveAttribute("aria-pressed", "true");
    expect(pressed.className).not.toMatch(/after:bg-|hover:after:bg-/);
    // "On" is still visible: Gulf Blue label with a solid underline.
    expect(screen.getByText("Outstanding").className).toContain("text-primary-text");
  });
});

describe("phone '+' (sonnet-B R4-2, opus-B R4-4)", () => {
  it("is not drawn on Vault or Margin", () => {
    expect(showPhoneFab("vault")).toBe(false);
    expect(showPhoneFab("margin")).toBe(false);
  });
});
