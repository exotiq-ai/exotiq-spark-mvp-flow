import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { ModuleTabs } from "@/components/common/ModuleTabs";
import { edgeCovers, tabScrollTarget, TAB_EDGE_CUE } from "@/lib/moduleTabParam";

/**
 * Council round 7, area S, item 1 (fable-A R6-3, fable-B R6-2): on touch widths the scrolling tab row is
 * the plain native pattern: no arrow buttons and no solid cover, scroll-snap, the open tab brought into
 * view, a short fade at an edge that has more. Arrows only from lg.
 */

// Six tabs as Margin draws them at 375 px (text-sm, 12 px side padding), after the row's 16 px padding.
const WIDTHS = [50, 85, 75, 82, 80, 85];
const LIST_PAD = 16;
const VIEW = 375;
const SNAP_PAD = 40; // scroll-pl-10 below lg
const lefts = WIDTHS.map((_, i) => LIST_PAD + WIDTHS.slice(0, i).reduce((a, b) => a + b, 0));
const SCROLL_WIDTH = LIST_PAD * 2 + WIDTHS.reduce((a, b) => a + b, 0);

function wholeTabs(scrollLeft: number): number[] {
  return lefts
    .map((left, i) => ({ i, left, right: left + WIDTHS[i] }))
    .filter((t) => t.left >= scrollLeft && t.right <= scrollLeft + VIEW)
    .map((t) => t.i);
}

describe("scrolling tab row at 375 px with six tabs", () => {
  for (let active = 0; active < WIDTHS.length; active++) {
    it(`tab ${active + 1} open: it is whole, with at least two whole tabs beside it`, () => {
      // Arrival: the row starts at 0, then is scrolled to the target.
      const target = tabScrollTarget({
        tabLeft: lefts[active],
        tabWidth: WIDTHS[active],
        scrollLeft: 0,
        clientWidth: VIEW,
        scrollWidth: SCROLL_WIDTH,
        padStart: SNAP_PAD,
      });
      const whole = wholeTabs(target);
      expect(whole).toContain(active);
      expect(whole.filter((i) => i !== active).length).toBeGreaterThanOrEqual(2);
    });
  }

  it("leaves the row alone when the open tab is already whole in view", () => {
    expect(
      tabScrollTarget({ tabLeft: lefts[2], tabWidth: WIDTHS[2], scrollLeft: 0, clientWidth: VIEW, scrollWidth: SCROLL_WIDTH, padStart: SNAP_PAD }),
    ).toBe(0);
  });

  it("brings a tab cut by the end to the start's snap position, clamped to the row's end", () => {
    const max = SCROLL_WIDTH - VIEW;
    expect(
      tabScrollTarget({ tabLeft: lefts[4], tabWidth: WIDTHS[4], scrollLeft: 0, clientWidth: VIEW, scrollWidth: SCROLL_WIDTH, padStart: SNAP_PAD }),
    ).toBe(Math.min(max, lefts[4] - SNAP_PAD));
  });
});

describe("the tab bar draws no button over a tab on touch widths", () => {
  it("has edge arrows only from lg and a pointer-transparent fade below it", () => {
    const original = {
      scrollWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollWidth"),
      clientWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth"),
    };
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get: () => SCROLL_WIDTH });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => VIEW });
    const scrollTo = vi.fn();
    const originalScrollTo = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = scrollTo as unknown as typeof HTMLElement.prototype.scrollTo;
    try {
      const { container, getByTestId } = render(
        <ModuleTabs
          variant="scroll"
          urlParam={false}
          tabs={["P&L", "Expenses", "Review", "Partners", "Payouts", "Deposits"].map((label) => ({ id: label, label }))}
        >
          <div />
        </ModuleTabs>,
      );
      const scroller = getByTestId("module-tabs-scroller");
      expect(scroller.className).toContain("snap-x");
      expect(scroller.className).toContain("scroll-pl-10");
      // The arrow exists for wide screens only: on a touch width it is display:none, so it covers nothing.
      const arrow = getByTestId("module-tabs-edge-end");
      expect(arrow.className.split(/\s+/)).toContain("hidden");
      expect(arrow.className).toContain("lg:flex");
      // The touch cue is a short fade that never takes a tap.
      const fade = container.querySelector<HTMLElement>("[data-testid='module-tabs-fade-end']");
      expect(fade).not.toBeNull();
      expect(fade!.className).toContain("pointer-events-none");
      expect(fade!.className).toContain("lg:hidden");
      expect(fade!.className).toContain("w-5");
      // No solid ground on the fade: it runs from the page colour to transparent.
      expect(fade!.className).toContain("to-transparent");
    } finally {
      HTMLElement.prototype.scrollTo = originalScrollTo;
      if (original.scrollWidth) Object.defineProperty(HTMLElement.prototype, "scrollWidth", original.scrollWidth);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
      if (original.clientWidth) Object.defineProperty(HTMLElement.prototype, "clientWidth", original.clientWidth);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    }
  });
});

describe("the lg edge cue covers only a tab whose label is cut", () => {
  const tabs = [0, 100, 200, 300, 400].map((left) => ({ left, right: left + 100 }));
  it("ignores a tab whose padding alone runs under the cue (fable-A R6-3)", () => {
    // Window 0..345: the cue's inner edge is at 301. Tab 200-300's label ends at 288 (12 px padding), so
    // only its padding runs under the cue and it stays in view; tab 300-400 is cut and is covered.
    expect(edgeCovers(tabs, 0, 345, { start: false, end: true }, TAB_EDGE_CUE, 12).end).toBe(45);
  });
  it("treats a tab that starts on the cue's edge as clear of it (fable-B R6-2)", () => {
    // Window from 57: tab 100-200 starts 43 px in, a pixel short of the 44 px cue. It is not covered;
    // the cut tab 0-100 is, within the plain cue.
    expect(edgeCovers(tabs, 57, 400, { start: true, end: false }).start).toBe(TAB_EDGE_CUE);
  });
});
