/**
 * Council round 14 → 15, area T: the last pieces written for a white page that sit on the grey canvas.
 * - fable-B R14-1 (and opus-A, opus-B taste): one row hover on the canvas. The fill reaches 8 px past the row's
 *   content on each side (src/lib/canvasRow.ts), in Photos (and, until round 16, Pulse, FleetCopilot's System
 *   alerts and MotorIQ); nothing between those rows and the page clips the overhang, and the page's own padding
 *   (16 px on a phone) holds it.
 * - Round 16 (owner, 2026-12-03): Pulse's sections and FleetCopilot's lists moved onto cards. Their rows replaced
 *   the overhang with the card's row (SECTION_CARD_ROW_BUTTON, src/lib/homeSurface.ts): edge to edge on the card,
 *   on its inset, the card clipping the hover to its corners.
 * - opus-B R14-2 / fable-B R13-4: Margin's load error draws the full rule on the page, the soft one in a card.
 * - opus-B R14-7: the Demand forecast loads with the shared tab-body skeleton on the full muted fill.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CANVAS_ROW_HOVER } from "@/lib/canvasRow";
import { SECTION_CARD, SECTION_CARD_ROW_BUTTON } from "@/lib/homeSurface";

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
const CARD_ROW = SECTION_CARD_ROW_BUTTON.split(" ");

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

/** A row in a card: the card's row, never the canvas overhang; the card around it clips the hover to its corners. */
const expectCardRow = (row: HTMLElement) => {
  expect(classesOf(row)).toEqual(expect.arrayContaining(CARD_ROW));
  expect(classesOf(row)).not.toContain("-mx-2");
  expect(classesOf(row)).not.toContain("w-[calc(100%+1rem)]");
  const card = row.closest("section") as HTMLElement;
  expect(classesOf(card)).toEqual(expect.arrayContaining(SECTION_CARD.split(" ")));
};

describe("one row hover on the canvas (fable-B R14-1)", () => {
  it("is the full muted fill, 8 px past the content on each side, at the row's full width", () => {
    expect(RECIPE).toEqual(expect.arrayContaining(["-mx-2", "px-2", "rounded-md", "hover:bg-muted", "w-[calc(100%+1rem)]"]));
    // A fixed width, not w-full: a <button> keeps its fit-content width even as a block, so -mx-2 alone would
    // shift it left instead of widening it.
    expect(RECIPE).not.toContain("w-full");
  });

  it("Pulse (round 16): fleet status and on-rent rows are the card's rows at every width, clipped by their card", () => {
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
    for (const row of rows) expectCardRow(row);
  });

  it("Pulse → Next 4 hours (round 16): the row starts at the card's edge; a call button on its line sits on the card's inset", () => {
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
      expectCardRow(row);
      expect(classesOf(row)).toContain("flex-1");
    }
    // With a call button the row gives up its right inset to it; without one it keeps the card's inset.
    expect(classesOf(withPhone)).toEqual(expect.arrayContaining(["pr-2", "sm:pr-2"]));
    expect(classesOf(without)).not.toContain("pr-2");
    const call = screen.getByRole("link", { name: "Call Renter p1" });
    expect(classesOf(call)).toEqual(expect.arrayContaining(["mr-1", "sm:mr-2", "h-10", "w-10"]));
  });

  it("Pulse → Late returns are the card's rows too (round 16)", () => {
    fleet.current = { vehicles, bookings: [booking("late-1", "v1", "active", -72, -5)] };
    render(
      <MemoryRouter>
        <VehiclesOutNow />
      </MemoryRouter>,
    );
    const row = screen.getByRole("button", { name: /Late: .* late\. View booking/ });
    expectCardRow(row);
  });

  it("Fleet status rows render on their own as the card's rows (round 16)", () => {
    fleet.current = { vehicles, bookings: [] };
    render(
      <MemoryRouter>
        <FleetStatusRows />
      </MemoryRouter>,
    );
    for (const row of screen.getAllByRole("button")) {
      expect(classesOf(row)).toEqual(expect.arrayContaining(CARD_ROW));
      expect(classesOf(row)).not.toContain("-mx-2");
    }
  });

  it("Photos' vehicle rows use the shared recipe, no square or flush band; FleetCopilot's alerts are the card's rows (round 16)", () => {
    const core = read("src/components/dashboard/CoreEnhanced.tsx");
    expect(core).toContain('className={cn("group flex items-start gap-3 py-3", SECTION_CARD_ROW_BUTTON)}');
    expect(core).not.toContain("CANVAS_ROW_HOVER");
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
