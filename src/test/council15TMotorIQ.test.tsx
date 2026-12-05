/**
 * Council round 14 → 15, area T: MotorIQ with more than one location in view.
 * - opus-B R14-6: two cars with the same name at two locations (two rates) looked identical in "Your cars" and in
 *   Dynamic pricing. With more than one location in view, each row names its location (src/lib/carLocations.ts);
 *   with one location in view nothing is added.
 * - fable-B R14-1: "Your cars" rows take the canvas row hover at every width, and the lg header row starts at the
 *   same edge as the rows' content. Round 16: "Your cars" is one card, so its rows take the card's row instead
 *   (edge to edge on the card, on its inset); the lg header shares that inset.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { carLocationLabels } from "@/lib/carLocations";
import { SECTION_CARD_ROW_BUTTON } from "@/lib/homeSurface";
import type { MotorIQState } from "@/hooks/useMotorIQ";

vi.mock("@/hooks/useMoney", () => ({
  useMoney: () => ({ money: (n: number | string | null | undefined) => `$${Number(n ?? 0).toLocaleString("en-US")}` }),
}));
vi.mock("@/components/motoriq/UtilizationRateChart", () => ({ UtilizationRateChart: () => null }));
vi.mock("@/hooks/useRateOverrideActions", () => ({
  useRateOverrideActions: () => ({ apply: async () => undefined, revoke: async () => undefined }),
}));
const fleet = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@/hooks/useLocationFilteredFleet", () => ({ useLocationFilteredFleet: () => fleet.current }));

import { MotorIQOverview } from "@/components/motoriq/MotorIQOverview";
import { PricingEngineCard } from "@/components/motoriq/PricingEngineCard";

const locations = [
  { id: "loc-a", name: "Harbor Point" },
  { id: "loc-b", name: "Desert Ridge" },
];

describe("which location a car stands at (opus-B R14-6)", () => {
  const vehicles = [
    { id: "c1", location_id: "loc-a" },
    { id: "c2", location_id: "loc-b" },
    { id: "c3", location_id: null, location: " Lakeside " },
    { id: "c4", location_id: "loc-unknown", location: null },
  ];

  it("names each car's location when the cars stand at more than one", () => {
    const labels = carLocationLabels(["c1", "c2", "c3", "c4"], vehicles, locations);
    expect(Object.fromEntries(labels)).toEqual({ c1: "Harbor Point", c2: "Desert Ridge", c3: "Lakeside" });
  });

  it("adds nothing when every car in view is at one location", () => {
    expect(carLocationLabels(["c1"], vehicles, locations).size).toBe(0);
    expect(carLocationLabels(["c1", "c4"], vehicles, locations).size).toBe(0);
    const sameplace = [{ id: "x", location_id: "loc-a" }, { id: "y", location_id: "loc-a" }];
    expect(carLocationLabels(["x", "y"], sameplace, locations).size).toBe(0);
  });

  it("copes with no fleet data at all", () => {
    expect(carLocationLabels(["c1"], undefined, undefined).size).toBe(0);
  });
});

const car = (id: string, name: string, rate: number) => ({
  id,
  name,
  segment: "sports",
  outOfService: false,
  currentRate: rate,
  forward7: { share: 0 },
  trailing30: { share: 0.3 },
});
const rec = (id: string, name: string, rate: number) => ({
  vehicleId: id,
  name,
  action: "hold",
  confidence: "high",
  currentRate: rate,
  recommendedRate: rate,
  changePct: 0,
  drivers: [],
  holdReasons: [],
  eventRates: [],
  estimate: null,
  speakable: "",
});
const twins = [car("m-a", "Test GT Coupe", 600), car("m-b", "Test GT Coupe", 897)];
const state = {
  eventsReady: true,
  blockedUnavailable: false,
  activeRateOverrides: [],
  snapshot: {
    asOf: "2026-12-03",
    timeZone: "America/Phoenix",
    scope: "all locations",
    summary: "2 cars across all locations.",
    insights: [],
    outcomes: null,
    facts: {
      vehicles: twins,
      fleet: {
        forward7: { share: 0, booked: 0, available: 14 },
        trailing30: { share: 0.3 },
        bookedRevenueNext30: { value: 0 },
        earnedLast30: { value: 1000 },
      },
    },
    recommendations: [rec("m-a", "Test GT Coupe", 600), rec("m-b", "Test GT Coupe", 897)],
  },
} as unknown as MotorIQState;

const twoPlaces = { vehicles: [{ id: "m-a", location_id: "loc-a" }, { id: "m-b", location_id: "loc-b" }], locations };
const onePlace = { vehicles: [{ id: "m-a", location_id: "loc-a" }, { id: "m-b", location_id: "loc-a" }], locations };

const renderOverview = () =>
  render(
    <MemoryRouter>
      <MotorIQOverview state={state} canApply onApplyRates={() => undefined} onOpenVehicle={() => undefined} onOpenTab={() => undefined} />
    </MemoryRouter>,
  );

describe("MotorIQ → Your cars (opus-B R14-6, fable-B R14-1)", () => {
  it("tells two cars with one name apart by their location, on the row and in its name", () => {
    fleet.current = twoPlaces;
    renderOverview();
    const section = screen.getByRole("region", { name: "Your cars" });
    expect(within(section).getByRole("button", { name: "Test GT Coupe, Harbor Point: open rate editor" })).toBeInTheDocument();
    expect(within(section).getByRole("button", { name: "Test GT Coupe, Desert Ridge: open rate editor" })).toBeInTheDocument();
    // The second line is the shared "a · b" list: the group, then the place.
    const line = within(section).getByText("Desert Ridge").closest("[data-inline-list]") as HTMLElement;
    expect(line.textContent).toBe("Sports carsDesert Ridge");
  });

  it("adds no location when the cars in view stand at one place", () => {
    fleet.current = onePlace;
    renderOverview();
    const section = screen.getByRole("region", { name: "Your cars" });
    expect(within(section).queryByText("Harbor Point")).toBeNull();
    expect(within(section).getAllByRole("button", { name: "Test GT Coupe: open rate editor" })).toHaveLength(2);
  });

  it("rows are the card's rows at every width (round 16); the lg header starts where their content does", () => {
    fleet.current = onePlace;
    renderOverview();
    const section = screen.getByRole("region", { name: "Your cars" });
    for (const row of within(section).getAllByRole("button", { name: /open rate editor/ })) {
      const classes = row.className.split(/\s+/);
      for (const c of SECTION_CARD_ROW_BUTTON.split(" ")) expect(classes).toContain(c);
      // No canvas overhang, and no inset that changes from lg only: the same inset at 375 as at 1440.
      expect(classes).not.toContain("-mx-2");
      expect(classes.some((c) => /^lg:(px|-mx)-/.test(c))).toBe(false);
    }
    // The column names sit on the same inset as the rows' content.
    const header = section.querySelector('[aria-hidden="true"].lg\\:grid') as HTMLElement;
    const headerPad = header.className.split(/\s+/).filter((c) => /(^|:)px-/.test(c));
    expect(headerPad).toEqual(["px-4", "sm:px-5"]);
    // The card clips the rows' hover to its corners.
    expect(section.className.split(/\s+/)).toEqual(expect.arrayContaining(["overflow-hidden", "rounded-xl", "border", "bg-card"]));
  });
});

describe("MotorIQ → Dynamic pricing names the place too (opus-B R14-6)", () => {
  it("adds the location to each car's line when more than one is in view", () => {
    fleet.current = twoPlaces;
    render(
      <MemoryRouter>
        <PricingEngineCard state={state} canApply onApplyRates={() => undefined} onEditRate={() => undefined} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Sports cars · Harbor Point · next 7 days/)).toBeInTheDocument();
    expect(screen.getByText(/Sports cars · Desert Ridge · next 7 days/)).toBeInTheDocument();
  });

  it("leaves the line as it was with one location in view", () => {
    fleet.current = onePlace;
    render(
      <MemoryRouter>
        <PricingEngineCard state={state} canApply onApplyRates={() => undefined} onEditRate={() => undefined} />
      </MemoryRouter>,
    );
    expect(screen.getAllByText(/^Sports cars · next 7 days/)).toHaveLength(2);
  });
});
