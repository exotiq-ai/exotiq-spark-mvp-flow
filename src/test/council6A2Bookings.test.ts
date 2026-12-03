/**
 * Council round 6, area A2: Today's schedule reads as a schedule (today's pickups and returns by
 * time, then late returns with the day they were due, then cars out), one name per car on every
 * screen, and Customers' booking dates as two labelled facts.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { todaysSchedule } from "@/lib/todaysBookings";
import { vehicleDisplayName, bookingVehicleName } from "@/lib/vehicleDisplayName";
import { customerBookingFacts } from "@/lib/customerBookingDates";

const read = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8");
const now = new Date(2026, 11, 2, 12, 0, 0); // Dec 2, 2026, noon local
const at = (m: number, d: number, h: number) => new Date(2026, m, d, h, 0, 0).toISOString();
const bk = (id: string, start: string, end: string, status = "confirmed") =>
  ({ id, status, start_date: start, end_date: end });

describe("Today's schedule (fable R5-1, R5-2; opus R5-2)", () => {
  const late = bk("late", at(10, 21, 12), at(10, 28, 12), "active");
  const out = bk("out", at(10, 30, 9), at(11, 5, 10), "active");
  const pickupLater = bk("pickup-2pm", at(11, 2, 14), at(11, 4, 14));
  const pickupEarly = bk("pickup-9am", at(11, 2, 9), at(11, 6, 9), "active");
  const returnToday = bk("return-5pm", at(10, 29, 9), at(11, 2, 17), "active");
  const rows = todaysSchedule([late, out, pickupLater, pickupEarly, returnToday], now);

  it("puts today's pickups and returns first, in time order, then late returns, then cars out", () => {
    expect(rows.map((r) => r.booking.id)).toEqual(["pickup-9am", "pickup-2pm", "return-5pm", "late", "out"]);
    expect(rows.map((r) => r.group)).toEqual(["today", "today", "today", "late", "out"]);
  });

  it("gives a late return the day it was due and how late it is, never its pickup hour", () => {
    const row = rows.find((r) => r.booking.id === "late");
    expect(row?.when).toBe("Due back Nov 28, 2026 · 4 days late");
    expect(row?.when).not.toContain("12:00 PM");
  });

  it("labels today's rows as a pickup or a return at a time, and cars out by their return day", () => {
    expect(rows.find((r) => r.booking.id === "pickup-2pm")?.when).toBe("Pickup 2:00 PM");
    expect(rows.find((r) => r.booking.id === "return-5pm")?.when).toBe("Return 5:00 PM");
    expect(rows.find((r) => r.booking.id === "out")?.when).toBe("Due back Dec 5, 2026");
  });

  it("says one day late in the singular", () => {
    const oneDay = bk("one", at(10, 25, 9), at(11, 1, 11), "active");
    expect(todaysSchedule([oneDay], now)[0].when).toBe("Due back Dec 1, 2026 · 1 day late");
  });

  it("the overview pages the schedule and the other lists with Show more controls, not dead text", () => {
    const src = read("components/dashboard/BookEnhanced.tsx");
    expect(src).toContain("todaysSchedule(");
    expect(src).not.toMatch(/more pending/);
    expect(src).not.toMatch(/Showing \{todayBookings\.length\}/);
    expect(src).not.toContain("formatTime(booking.start_date)}</span>");
    for (const f of ["UpcomingBookingsCard", "PreviousBookingsCard"]) {
      const card = read(`components/dashboard/${f}.tsx`);
      expect(card).toContain("<ShowMoreRow");
      expect(card).not.toMatch(/\+\{remaining\} more/);
    }
  });
});

describe("one name per car (opus R5-3, R5-7)", () => {
  it("prefers the fleet name, then year make model, then the booking's stored name", () => {
    expect(vehicleDisplayName({ name: "Audi S8 Plus", year: 2017, make: "Audi", model: "S8" })).toBe("Audi S8 Plus");
    expect(vehicleDisplayName({ name: "", year: 2017, make: "Audi", model: "S8" })).toBe("2017 Audi S8");
    expect(vehicleDisplayName(null, "Imported coupe")).toBe("Imported coupe");
    expect(vehicleDisplayName(undefined)).toBe("Unknown vehicle");
  });

  it("finds the booking's car in the fleet before falling back to the stored name", () => {
    const vehicles = [{ id: "v1", name: "Track car", year: 2024, make: "Acme", model: "Roadster" }];
    expect(bookingVehicleName({ vehicle_id: "v1", vehicle_name: "Old label" }, vehicles)).toBe("Track car");
    expect(bookingVehicleName({ vehicle_id: "gone", vehicle_name: "Old label" }, vehicles)).toBe("Old label");
    expect(bookingVehicleName({ vehicle_id: null, vehicle_name: null }, vehicles)).toBe("Unknown vehicle");
  });

  it("no copy of the name rule is left, and no hard-coded vehicle id", () => {
    for (const f of [
      "components/dashboard/BookEnhanced.tsx",
      "components/dashboard/UpcomingBookingsCard.tsx",
      "components/dashboard/PreviousBookingsCard.tsx",
      "components/dashboard/InspectionsTab.tsx",
      "hooks/useDailyBrief.ts",
    ]) {
      const src = read(f);
      expect(src, f).not.toMatch(/\[\s*\w+\.year,\s*\w+\.make,\s*\w+\.model\s*\]/);
      expect(src, f).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
    }
  });
});

describe("Customers booking dates (sonnet R5-3, opus R5-6)", () => {
  const rel = () => "3 days ago";
  const day = () => "Dec 9, 2026";

  it("shows the last and the next booking as two labelled facts", () => {
    expect(customerBookingFacts("2026-11-29", "2026-12-09", {}, rel, day)).toEqual({
      last: "3 days ago",
      next: "Dec 9, 2026",
      none: false,
    });
  });

  it("a customer with only a future booking has no last booking, not a 'Next' under 'Last'", () => {
    const facts = customerBookingFacts(undefined, "2026-12-09", {}, rel, day);
    expect(facts.last).toBe("—");
    expect(facts.next).toBe("Dec 9, 2026");
  });

  it("says 'No bookings yet' for a customer with none, and never 'Not on record'", () => {
    expect(customerBookingFacts(undefined, undefined, { lifetime_value: 0 }, rel, day)).toEqual({
      last: "No bookings yet",
      next: null,
      none: true,
    });
    const imported = customerBookingFacts(undefined, undefined, { lifetime_value: 19200 }, rel, day);
    expect(imported.last).toBe("—");
    expect(JSON.stringify(imported)).not.toMatch(/Not on record|Never/);
  });

  it("the list and the cards label the next booking as next", () => {
    expect(read("components/dashboard/CustomerListRow.tsx")).toContain("Next booking");
    expect(read("components/dashboard/CRMSection.tsx")).toContain("Next booking");
  });
});
