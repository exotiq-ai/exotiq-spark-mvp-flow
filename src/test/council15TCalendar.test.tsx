/**
 * Council round 14 → 15, area T: MotorIQ → Calendar's vehicle picker (opus-B R14-6).
 * Two cars with one name at two locations were listed twice under the same name. With more than one location in
 * view each option names its place (src/lib/carLocations.ts); with one location in view the options are the names.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const fleet = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@/hooks/useLocationFilteredFleet", () => ({ useLocationFilteredFleet: () => fleet.current }));
vi.mock("@/contexts/TeamContext", () => ({ useTeam: () => ({ currentTeam: { id: "team-1" } }) }));
vi.mock("@/hooks/useTenantTimeZone", () => ({ useTenantTimeZone: () => "America/New_York" }));
vi.mock("@/hooks/useRateOverrides", () => ({ useRateOverrides: () => ({ active: [] }) }));
vi.mock("@/hooks/useMoney", () => ({
  useMoney: () => ({ money: (n: number | string | null | undefined) => `$${Number(n ?? 0).toLocaleString("en-US")}` }),
}));
vi.mock("@/components/common/VehicleThumbnail", () => ({ VehicleThumbnail: () => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: async () => ({ data: { events: [] }, error: null }) } },
}));

import { PricingCalendar } from "@/components/dashboard/PricingCalendar";

const locations = [
  { id: "loc-a", name: "Harbor Point" },
  { id: "loc-b", name: "Desert Ridge" },
];
const car = (id: string, name: string, location_id: string) => ({ id, name, make: "Test", model: "GT", location_id, location: null, daily_rate: 600 });
const base = { bookings: [], maintenance: [], damageClaims: [], locations };

const openPicker = async () => {
  render(<PricingCalendar />);
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Show the calendar for" }), { key: "ArrowDown" });
  return (await screen.findAllByRole("option")).map((o) => o.textContent);
};

describe("MotorIQ → Calendar: the vehicle picker (opus-B R14-6)", () => {
  beforeEach(() => {
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
  });

  it("names each car's location when the cars in view stand at more than one", async () => {
    fleet.current = { ...base, vehicles: [car("m-a", "Test GT Coupe", "loc-a"), car("m-b", "Test GT Coupe", "loc-b")] };
    expect(await openPicker()).toEqual(["All vehicles", "Test GT Coupe · Harbor Point", "Test GT Coupe · Desert Ridge"]);
  });

  it("lists the names alone when every car is at one location", async () => {
    fleet.current = { ...base, vehicles: [car("m-a", "Test GT Coupe", "loc-a"), car("m-b", "Test Roadster", "loc-a")] };
    expect(await openPicker()).toEqual(["All vehicles", "Test GT Coupe", "Test Roadster"]);
  });
});
