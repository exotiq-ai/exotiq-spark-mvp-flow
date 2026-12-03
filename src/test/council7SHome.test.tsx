import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import { bookingsTileMeta } from "@/components/dashboard/widgets/QuickJumpTiles";

vi.mock("@/hooks/useLocationFilteredFleet", () => ({ useLocationFilteredFleet: () => ({ vehicles: [], bookings: [] }) }));

const read = (file: string) => readFileSync(file, "utf8");

// Council round 7, area S: section titles, the Home tile and spacing, the digest dialog, accordion rows.

describe("section titles use the one shared class (opus-A R6-5)", () => {
  it("Home's Recent activity, Jump to and the weekly digest titles are .section-title", () => {
    expect(read("src/components/dashboard/widgets/LiveActivityStrip.tsx")).toMatch(/<h2 className="section-title[^"]*">Recent activity<\/h2>/);
    expect(read("src/components/dashboard/widgets/QuickJumpTiles.tsx")).toMatch(/<h2 className="section-title[^"]*">Jump to<\/h2>/);
    const digest = read("src/components/dashboard/WeeklyDigestCard.tsx");
    expect(digest).toMatch(/<h2 className="section-title">No weekly digest yet/);
    expect(digest).not.toMatch(/<h2 className="[^"]*text-sm font-semibold/);
  });

  it("sets the heading face whatever the tag, so a span title matches its h2 siblings", () => {
    const css = read("src/index.css");
    const rule = css.slice(css.indexOf(".section-title {"), css.indexOf("}", css.indexOf(".section-title {")));
    expect(rule).toContain("@apply text-base font-semibold;");
    expect(rule).toContain("font-family: 'Dfaalt'");
  });
});

describe("Home: the Bookings tile says what it counts (opus-A R6-4)", () => {
  it("names Today's schedule, not a bare 'today' beside the pickups and returns figures", () => {
    expect(bookingsTileMeta(1)).toBe("1 on today's schedule");
    expect(bookingsTileMeta(0)).toBe("Nothing scheduled today");
    expect(bookingsTileMeta(3)).not.toMatch(/^\d+ today$/);
  });
});

// Owner, 2026-12-03: the attention list and the week row are cards now (ownerFeedbackHomeCards.test.ts).
describe("Home: the attention list's footer and the week row (sonnet-A R6-2, owner)", () => {
  const brief = read("src/components/dashboard/DailyBriefCard.tsx");
  it("'See N more' is the list card's footer row: 40 px, full width, under a rule, on the rows' inset", () => {
    const button = brief.slice(brief.indexOf("onClick={onToggleShowAll}"), brief.indexOf("See ${issues.length - 5} more"));
    expect(button).toContain("min-h-10");
    expect(button).toContain("w-full");
    expect(button).toContain("border-t");
    expect(button).toContain("px-4 sm:px-5");
  });
  it("the summarize row is its own card, in the brief's 20 px rhythm", () => {
    expect(brief).toMatch(/<div className=\{HOME_CARD\} data-testid="brief-digest-strip">/);
    expect(brief).toContain('<section className="space-y-5" aria-label="Daily brief">');
    expect(read("src/components/dashboard/DashboardOverviewEnhanced.tsx")).toContain("space-y-8 sm:space-y-10");
  });
});

describe("the full digest grows and scrolls with its dialog, never clips (fable-A R6-1 lead)", () => {
  it("has no inner max-height scroll box", () => {
    const digest = read("src/components/dashboard/WeeklyDigestCard.tsx");
    expect(digest).not.toContain("ScrollArea");
    expect(read("src/components/ui/dialog.tsx")).toMatch(/max-h-\[85vh\] overflow-y-auto/);
  });
  it("a ScrollArea with a max height hands it to its viewport, so it scrolls instead of clipping", () => {
    const { container } = render(
      <ScrollArea className="max-h-[400px]">
        <div style={{ height: 900 }}>rows</div>
      </ScrollArea>,
    );
    const viewport = container.querySelector<HTMLElement>("[data-radix-scroll-area-viewport]");
    expect(viewport?.className).toContain("max-h-[inherit]");
  });
});

describe("accordion rows use the body face (opus-C R6-1)", () => {
  it("the trigger is a .row-title button inside Radix's h3", () => {
    render(
      <Accordion type="single" collapsible>
        <AccordionItem value="a">
          <AccordionTrigger>
            <span>2024 Example GT</span>
          </AccordionTrigger>
          <AccordionContent>Details</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );
    const trigger = screen.getByRole("button", { name: /2024 Example GT/ });
    expect(trigger.className).toContain("row-title");
    expect(trigger.className).not.toMatch(/\bfont-medium\b/);
    expect(trigger.closest("h3")).not.toBeNull();
  });
});

describe("ErrorBoundary fallback={null} draws nothing (fable-C R6-3, the boundary half)", () => {
  it("does not fall through to the full error card", () => {
    const Boom = () => {
      throw new Error("boom");
    };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { container } = render(
        <ErrorBoundary fallback={null}>
          <Boom />
        </ErrorBoundary>,
      );
      expect(container).toBeEmptyDOMElement();
      expect(screen.queryByText("Something went wrong")).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});

describe("tablet overlay sidebar (opus-A taste)", () => {
  it("names its footer button for what it does over the page: Close menu", () => {
    const src = read("src/components/dashboard/DashboardSidebarEnhanced.tsx");
    expect(src).toContain('overlay ? "Close menu" : "Collapse"');
  });
});
