/**
 * Council round 5, area A2: Bookings, Customers and Fleet after the round-4 reviews.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bookingsForToday, countActiveRentals, isLateReturn } from "@/lib/todaysBookings";
import { fleetStatusCounts } from "@/lib/fleetMetrics";
import { vehicleSubtitle } from "@/lib/fleetCardStatus";
import { photoQualityHint } from "@/lib/fleetTabKpis";
import { lastBookingText } from "@/lib/customerBookingDates";

const read = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8");
const now = new Date(2026, 11, 2, 12, 0, 0);
const at = (d: number, h: number) => new Date(2026, 11, d, h, 0, 0).toISOString();
const bk = (id: string, start: string, end: string, status = "confirmed", vehicle_id = id) =>
  ({ id, vehicle_id, status, start_date: start, end_date: end });

describe("Bookings Overview uses the shared out / late rule (R4-2)", () => {
  const late = bk("late", new Date(2026, 10, 20, 9).toISOString(), new Date(2026, 10, 25, 9).toISOString(), "active");
  const out = bk("out", at(1, 9), at(4, 9), "active");
  const never = bk("never", new Date(2026, 10, 10, 9).toISOString(), new Date(2026, 10, 12, 9).toISOString(), "confirmed");
  const list = [never, out, late];

  it("counts a late car as an active rental, as Home counts it out", () => {
    expect(countActiveRentals(list, now)).toBe(2);
    expect(fleetStatusCounts([{ id: "late" }, { id: "out" }, { id: "never" }], list, now).out).toBe(2);
  });

  it("lists the late car first in today's schedule, and marks it late", () => {
    const today = bookingsForToday(list, now);
    expect(today.map((b) => b.id)).toEqual(["late", "out"]);
    expect(isLateReturn(late, now)).toBe(true);
    expect(isLateReturn(out, now)).toBe(false);
  });

  it("only says no car is out when the list is empty", () => {
    expect(bookingsForToday([never], now)).toEqual([]);
  });

  it("Overview reads the shared counts and accepts the never-picked-up view", () => {
    const src = read("components/dashboard/BookEnhanced.tsx");
    expect(src).toContain("fleetStatusCounts(vehicles, bookings");
    expect(src).toContain("neverPickedUpAt(bookings");
    expect(src).toContain("searchParams.get('view') === NEVER_PICKED_UP_VIEW");
    expect(src).toContain("Late return");
  });
});

describe("phone Pending approval row (R4-2 / R4-3 / R4-1)", () => {
  it("stacks below sm: text full width, actions on their own line", () => {
    const src = read("components/dashboard/BookEnhanced.tsx");
    expect(src).toContain('className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-x-3"');
    expect(src).toContain("break-words sm:truncate");
  });
});

describe("vehicle subtitle (opus R4-5)", () => {
  it("keeps the whole line when the name sits in the middle of it", () => {
    expect(vehicleSubtitle("Audi S8", { year: 2017, make: "Audi", model: "S8 Plus" })).toBe("2017 Audi S8 Plus");
  });
  it("still cuts a name that ends the line", () => {
    expect(vehicleSubtitle("Porsche 911 Turbo S", { year: 2023, make: "Porsche", model: "911 Turbo S" })).toBe("2023");
  });
});

describe("photo quality speaks of the photos, not the fleet (fable R4-15)", () => {
  it("names the photos it averaged", () => {
    expect(photoQualityHint(99, 45)).toBe("Excellent across 45 photos");
    expect(photoQualityHint(99)).not.toMatch(/fleet/);
  });
});

describe("customer last booking is honest (opus R4-7)", () => {
  const rel = () => "3 days ago";
  const day = () => "Dec 9, 2026";
  it("shows the next booking when only a future one exists", () => {
    expect(lastBookingText(undefined, "2026-12-09", {}, rel, day)).toBe("Next Dec 9, 2026");
  });
  it("says 'Not on record' beside stored history, never 'Never'", () => {
    expect(lastBookingText(undefined, undefined, { lifetime_value: 19200 }, rel, day)).toBe("Not on record");
    expect(lastBookingText(undefined, undefined, { lifetime_value: 0, total_bookings: 0 }, rel, day)).toBe("Never");
    expect(lastBookingText("2026-11-29", undefined, {}, rel, day)).toBe("3 days ago");
  });
});

describe("Fleet screens (sonnet R4-2, fable R4-11/13/14, opus R4-3/R4-10, sonnet R4-6)", () => {
  it("lets a card name wrap to two lines instead of hiding it behind a tooltip", () => {
    const src = read("components/fleet/FleetVehicleCard.tsx");
    expect(src).toContain("line-clamp-2 break-words");
    expect(src).not.toContain("title={vehicle.name}");
  });

  it("keeps the header and tabs while loading, and puts phone desk jobs in one menu", () => {
    const src = read("components/fleet/FleetPageEnhanced.tsx");
    expect(src).not.toMatch(/if \(loading\) \{\s*return/);
    expect(src).toContain('aria-label="More fleet actions"');
    expect(src).not.toContain('description="Vehicle availability');
  });

  it("gives a maintenance row one status and Urgent only", () => {
    const src = read("components/fleet/MaintenanceHub.tsx");
    expect(src).not.toContain("bg-destructive/5");
    expect(src).not.toContain("PRIORITY_COLORS");
    expect(src).not.toMatch(/\$\$\{/);
  });

  it("draws Photos and Pricing as sections, and pages Photos by vehicle", () => {
    const photos = read("components/photos/PhotoHubTab.tsx");
    expect(photos).not.toContain('<Card variant="flat">');
    expect(photos).toContain("<ShowMoreRow");
    expect(read("components/fleet/FleetPricingTab.tsx")).not.toContain("<Card");
  });
});

describe("Payments at desktop is a table (opus R4-12)", () => {
  it("names the columns once and keeps the labels for screen readers only", () => {
    const src = read("components/dashboard/PaymentTracker.tsx");
    expect(src).toContain("xl:grid-cols-subgrid");
    expect(src).toContain("xl:sr-only");
    expect(src).not.toMatch(/\$\$\{/);
  });
});
