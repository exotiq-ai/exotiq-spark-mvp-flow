/**
 * Council round 14 → 15, area T: the last pieces written for a white page that sit on the grey canvas.
 * - fable-B R14-1 (and opus-A, opus-B taste): one row hover on the canvas. The fill reaches 8 px past the row's
 *   content on each side (src/lib/canvasRow.ts), in Pulse, FleetCopilot's System alerts, MotorIQ and Photos;
 *   nothing between those rows and the page clips the overhang, and the page's own padding (16 px on a phone)
 *   holds it.
 * - opus-B R14-2 / fable-B R13-4: Margin's load error draws the full rule on the page, the soft one in a card.
 * - opus-B R14-7: the Demand forecast loads with the shared tab-body skeleton on the full muted fill.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CANVAS_ROW_HOVER } from "@/lib/canvasRow";

const fleet = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@/hooks/useLocationFilteredFleet", () => ({ useLocationFilteredFleet: () => fleet.current }));

import { FleetStatusRows } from "@/components/dashboard/pulse/FleetStatusRows";
import { VehiclesOutNow } from "@/components/dashboard/pulse/VehiclesOutNow";
import { NextFourHours } from "@/components/dashboard/pulse/NextFourHours";
import { HappeningNow } from "@/components/dashboard/pulse/HappeningNow";
import { EventImpactOverview } from "@/components/dashboard/EventImpactOverview";
import { MarginLoadError } from "@/components/margin/MarginLoadError";
import { SkeletonModuleBody } from "@/components/ui/skeleton-specialized";

const root = resolve(__dirname, "../..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const classesOf = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/);
const RECIPE = CANVAS_ROW_HOVER.split(" ");

const HOUR = 60 * 60 * 1000;
const iso = (hoursFromNow: number) => new Date(Date.now() + hoursFromNow * HOUR).toISOString();
const vehicles = [
  { id: "v1", make: "Test", model: "Coupe", status: "available" },
  { id: "v2", make: "Test", model: "Roadster", status: "available" },
];
const booking = (id: string, vehicle_id: string, status: string, start: number, end: number, phone: string | null = null) => ({
  id,
  vehicle_id,
  status,
  start_date: iso(start),
  end_date: iso(end),
  customer_name: `Renter ${id}`,
  customer_phone: phone,
});

/** Nothing from the row up to the rendered root may clip the 8 px overhang. */
const expectNoClipping = (row: HTMLElement) => {
  let el: HTMLElement | null = row;
  while (el && el !== document.body) {
    expect(el.getAttribute("class") ?? "", el.tagName).not.toMatch(/\boverflow-(hidden|x-hidden|clip|auto|x-auto)\b/);
    el = el.parentElement;
  }
};

describe("one row hover on the canvas (fable-B R14-1)", () => {
  it("is the full muted fill, 8 px past the content on each side, at the row's full width", () => {
    expect(RECIPE).toEqual(expect.arrayContaining(["-mx-2", "px-2", "rounded-md", "hover:bg-muted", "w-[calc(100%+1rem)]"]));
    // A fixed width, not w-full: a <button> keeps its fit-content width even as a block, so -mx-2 alone would
    // shift it left instead of widening it.
    expect(RECIPE).not.toContain("w-full");
  });

  it("Pulse: fleet status and on-rent rows take it at phone width, with nothing clipping it", () => {
    fleet.current = { vehicles, bookings: [booking("out-1", "v1", "active", -5, 30)], payments: [] };
    render(
      <MemoryRouter>
        <HappeningNow />
      </MemoryRouter>,
    );
    const rows = [
      screen.getByRole("button", { name: /^1 Available\. Open Fleet$/ }),
      screen.getByRole("button", { name: /^Test Coupe, Renter out-1, On time: .*\. View booking$/ }),
    ];
    for (const row of rows) {
      expect(classesOf(row)).toEqual(expect.arrayContaining(RECIPE));
      expect(classesOf(row)).not.toContain("w-full");
      expectNoClipping(row);
    }
  });

  it("Pulse → Next 4 hours: the row overhangs on the left, and on the right only when no call button shares its line", () => {
    fleet.current = {
      vehicles,
      bookings: [booking("p1", "v1", "confirmed", 1, 30, "+10000000000"), booking("p2", "v2", "confirmed", 2, 30)],
    };
    render(
      <MemoryRouter>
        <NextFourHours />
      </MemoryRouter>,
    );
    const withPhone = screen.getByRole("button", { name: /Test Coupe, Renter p1\. View booking/ });
    const without = screen.getByRole("button", { name: /Test Roadster, Renter p2\. View booking/ });
    for (const row of [withPhone, without]) {
      expect(classesOf(row)).toEqual(expect.arrayContaining(["-ml-2", "px-2", "rounded-md", "hover:bg-muted", "flex-1"]));
      expectNoClipping(row);
    }
    expect(classesOf(withPhone)).not.toContain("-mr-2");
    expect(classesOf(without)).toContain("-mr-2");
    expect(screen.getByRole("link", { name: "Call Renter p1" })).toBeInTheDocument();
  });

  it("Pulse → Late returns use it too", () => {
    fleet.current = { vehicles, bookings: [booking("late-1", "v1", "active", -72, -5)] };
    render(
      <MemoryRouter>
        <VehiclesOutNow />
      </MemoryRouter>,
    );
    const row = screen.getByRole("button", { name: /Late: .* late\. View booking/ });
    expect(classesOf(row)).toEqual(expect.arrayContaining(RECIPE));
  });

  it("Fleet status rows render on their own with it", () => {
    fleet.current = { vehicles, bookings: [] };
    render(
      <MemoryRouter>
        <FleetStatusRows />
      </MemoryRouter>,
    );
    for (const row of screen.getAllByRole("button")) expect(classesOf(row)).toEqual(expect.arrayContaining(RECIPE));
  });

  it("FleetCopilot's alerts and Photos' vehicle rows use the shared recipe, no square or flush band", () => {
    const core = read("src/components/dashboard/CoreEnhanced.tsx");
    expect(core).toMatch(/className=\{cn\("group flex items-start gap-3 py-3 text-left[^"]*", CANVAS_ROW_HOVER\)\}/);
    const photos = read("src/components/photos/PhotoHubTab.tsx");
    expect(photos).toContain('className={cn("h-auto min-h-10 justify-between gap-3 whitespace-normal py-3", CANVAS_ROW_HOVER)}');
    expect(photos).not.toContain("rounded-none hover:bg-muted");
  });

  it("the page's own padding holds the overhang at every width (16 px on a phone)", () => {
    expect(read("src/pages/Dashboard.tsx")).toMatch(/<main[\s\S]{0,120}className="mobile-padding /);
    expect(read("src/index.css")).toMatch(/\.mobile-padding \{\s*@apply px-4 sm:px-6 lg:px-8;/);
  });

  it("is written down once in DESIGN_SYSTEM.md", () => {
    expect(read("DESIGN_SYSTEM.md")).toContain("**Row hover on the canvas:** one recipe, `CANVAS_ROW_HOVER`");
  });
});

describe("Margin's load error rule follows its surface (opus-B R14-2, fable-B R13-4)", () => {
  it("is the full edge on the page and the soft rule inside a card or sheet", () => {
    const { unmount } = render(<MarginLoadError message="Test failure" onRetry={() => undefined} />);
    const onPage = classesOf(screen.getByRole("alert"));
    expect(onPage).toContain("border-border");
    expect(onPage.some((c) => /^border-border\/\d+$/.test(c))).toBe(false);
    unmount();

    render(<MarginLoadError surface="card" message="Test failure" onRetry={() => undefined} />);
    expect(classesOf(screen.getByRole("alert"))).toContain("border-border/60");
  });

  it("the uses inside a white card or sheet say so; the tab-body uses keep the default", () => {
    for (const file of ["DepositLedgerTab", "RecurringTemplatesTab", "PartnerStatementDrawer"]) {
      expect(read(`src/components/margin/${file}.tsx`), file).toContain('<MarginLoadError surface="card"');
    }
    for (const file of ["ExpensesTab", "PartnersTab", "PartnerPayoutsTab", "ReviewTab", "MarginPeriodSummary"]) {
      expect(read(`src/components/margin/${file}.tsx`), file).not.toContain('surface="card"');
    }
  });
});

describe("loading on the canvas is on the full muted fill (opus-B R14-7)", () => {
  const days = Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-0${i + 2}`, demand: 50 }));
  const facts = { yoyChange: null, momChange: null, avgBookingDuration: "3 days" };

  it("the Demand forecast loads with the shared tab-body skeleton, never a fraction of muted", () => {
    const { container } = render(
      <EventImpactOverview events={[]} segmentMultipliers={null} days={days} loading facts={facts} />,
    );
    expect(screen.getByRole("status", { name: "Loading the forecast" })).toBeInTheDocument();
    expect(screen.getByTestId("tab-body-skeleton")).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/bg-muted\/\d+/);
  });

  it("'Your results, last time' loads on the full fill", () => {
    const { container } = render(
      <EventImpactOverview
        events={[]}
        segmentMultipliers={null}
        days={days}
        loading={false}
        facts={facts}
        history={{ status: "loading", results: [] } as never}
      />,
    );
    const block = container.querySelector(".animate-pulse.rounded-lg") as HTMLElement;
    expect(classesOf(block)).toContain("bg-muted");
  });

  it("the module-body skeleton's rows are full-strength rules, as the lists they stand in for", () => {
    render(<SkeletonModuleBody figures={0} rows={3} />);
    const rows = screen.getByTestId("skeleton-module-body").lastElementChild as HTMLElement;
    expect(classesOf(rows)).toEqual(expect.arrayContaining(["divide-border", "border-border"]));
    expect(rows.className).not.toMatch(/border\/\d+/);
  });
});
