/**
 * Council round 3, area A2 (fleet): one status per card, the booking-site note only as the
 * exception, no subtitle that repeats the name, honest inspection times, one photo count, and the
 * shared page header.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fleetPrimaryStatus, listingException, vehicleSubtitle, FLEET_STATUS_TONE } from "@/lib/fleetCardStatus";
import {
  averageInspectionMs,
  formatAverageInspectionTime,
  inspectionKpis,
  missingPhotosLine,
  NO_INSPECTION_TIME,
  photoCoverage,
} from "@/lib/fleetTabKpis";

const read = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8");

const base = {
  isRetired: false,
  isOutOfService: false,
  isBlocked: false,
  ops: null,
  hasActiveBooking: false,
  hasNextBooking: false,
};

describe("one status per fleet card", () => {
  it("leads with what stops the car being rented", () => {
    const ops = { label: "Needs fuel", tone: "warning" as const };
    expect(fleetPrimaryStatus({ ...base, isRetired: true, isOutOfService: true, ops }).label).toBe("Retired");
    expect(fleetPrimaryStatus({ ...base, isOutOfService: true, outOfServiceReturnLabel: "Mar 4", ops })).toEqual({
      label: "Out of service · back Mar 4",
      tone: "warning",
      source: "availability",
    });
    expect(fleetPrimaryStatus({ ...base, isBlocked: true, blockedReasonLabel: "Personal use", ops }).label).toBe(
      "Blocked · Personal use",
    );
  });

  it("then shows the ops status the lot team set", () => {
    expect(
      fleetPrimaryStatus({ ...base, ops: { label: "Needs fuel", tone: "warning" }, hasActiveBooking: true }),
    ).toEqual({ label: "Needs fuel", tone: "warning", source: "ops" });
  });

  it("falls back to where the car is in its bookings", () => {
    expect(fleetPrimaryStatus({ ...base, hasActiveBooking: true }).label).toBe("On rental");
    expect(fleetPrimaryStatus({ ...base, hasNextBooking: true }).label).toBe("Booked");
    expect(fleetPrimaryStatus(base)).toEqual({ label: "Available", tone: "success", source: "booking" });
  });

  it("styles every tone with tokens", () => {
    for (const t of Object.values(FLEET_STATUS_TONE)) {
      expect(`${t.dot} ${t.text} ${t.chip}`).not.toMatch(/-(?:[1-9]00|50|950)\b/);
      expect(`${t.dot} ${t.text} ${t.chip}`).not.toMatch(/accent/);
    }
  });
});

describe("booking-site note", () => {
  it("says nothing when the site is not live or the car is on it", () => {
    expect(listingException({ marketplaceLive: false, marketplace_visible: false })).toBeNull();
    expect(listingException({ marketplaceLive: true, marketplace_visible: true })).toBeNull();
    expect(listingException({ marketplaceLive: true, marketplace_visible: null })).toBeNull();
  });

  it("names the exception", () => {
    expect(listingException({ marketplaceLive: true, marketplace_visible: false })).toBe("Hidden from site");
    expect(listingException({ marketplaceLive: true, marketplace_visible: true, marketplace_unlisted: true })).toBe("Link only");
  });
});

describe("the line under a car's name", () => {
  const car = { year: 2023, make: "Porsche", model: "911 Turbo S" };

  it("is dropped when it repeats the name", () => {
    expect(vehicleSubtitle("2023 Porsche 911 Turbo S", car)).toBeNull();
    expect(vehicleSubtitle("2023 porsche  911 turbo s", car)).toBeNull();
    expect(vehicleSubtitle("Black 2023 Porsche 911 Turbo S", car)).toBeNull();
  });

  it("keeps only what the name leaves out", () => {
    expect(vehicleSubtitle("Porsche 911 Turbo S", car)).toBe("2023");
    expect(vehicleSubtitle("911 Turbo S", car)).toBe("2023 Porsche");
  });

  it("stays whole under a nickname", () => {
    expect(vehicleSubtitle("The Silver Arrow", car)).toBe("2023 Porsche 911 Turbo S");
    expect(vehicleSubtitle("", car)).toBe("2023 Porsche 911 Turbo S");
  });

  it("is nothing when there is nothing to say", () => {
    expect(vehicleSubtitle("Test car", { year: null, make: "", model: null })).toBeNull();
  });
});

describe("average inspection time", () => {
  it("never reads ~0 min", () => {
    expect(formatAverageInspectionTime(20_000)).toBe("< 1 min");
    expect(formatAverageInspectionTime(59_999)).toBe("< 1 min");
    expect(formatAverageInspectionTime(60_000)).toBe("~1 min");
    expect(formatAverageInspectionTime(12 * 60_000 + 20_000)).toBe("~12 min");
  });

  it("is a dash with no timed inspection", () => {
    expect(NO_INSPECTION_TIME).toBe("—");
    expect(formatAverageInspectionTime(null)).toBe("—");
    expect(formatAverageInspectionTime(Number.NaN)).toBe("—");
    expect(formatAverageInspectionTime(-5)).toBe("—");
  });

  it("averages only inspections with both timestamps", () => {
    expect(averageInspectionMs([{ started_at: null, completed_at: null }, { started_at: "2026-03-01T10:00:00Z" }])).toBeNull();
    expect(
      averageInspectionMs([
        { started_at: "2026-03-01T10:00:00Z", completed_at: "2026-03-01T10:10:00Z" },
        { started_at: "2026-03-01T11:00:00Z", completed_at: "2026-03-01T11:20:00Z" },
        { started_at: "2026-03-01T12:00:00Z", completed_at: null },
      ]),
    ).toBe(15 * 60_000);
  });

  it("leaves the figure out of the rail while there is nothing to time", () => {
    const keys = (avgTime: string) => inspectionKpis({ total: 3, pendingReview: 0, damageCount: 0, avgTime }).map((i) => i.key);
    expect(keys("—")).not.toContain("avg-time");
    expect(keys("< 1 min")).toContain("avg-time");
  });
});

describe("photo coverage", () => {
  const vehicles = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("derives the missing list and the covered count from the same vehicles", () => {
    const { missing, withPhotos } = photoCoverage(vehicles, { a: 4, b: 0, zz: 9 });
    expect(missing.map((v) => v.id)).toEqual(["b", "c"]);
    expect(withPhotos).toBe(1);
    expect(missing.length + withPhotos).toBe(vehicles.length);
  });

  it("words the line for one and for many", () => {
    expect(missingPhotosLine(1)).toBe("1 vehicle has no photos");
    expect(missingPhotosLine(30)).toBe("30 vehicles have no photos");
  });

  it("is the only source the Photos tab uses for the count", () => {
    const src = read("components/photos/PhotoHubTab.tsx");
    expect(src).toContain("photoCoverage(");
    expect(src).not.toContain("stats.vehiclesWithoutPhotos");
  });
});

describe("fleet page", () => {
  const page = read("components/fleet/FleetPageEnhanced.tsx");

  it("opens with the shared header, titled as the sidebar names it", () => {
    expect(page).toContain('<ModuleHeader title="Fleet"');
    expect(page).not.toContain("Fleet Management");
    expect(page).not.toMatch(/<h1\b/);
  });

  it("has no second title on the Pricing tab", () => {
    const pricing = read("components/fleet/FleetPricingTab.tsx");
    expect(pricing).not.toMatch(/>\s*Fleet pricing\s*</);
    expect(pricing).not.toMatch(/<h[12][^>]*>\s*<Tag/);
  });

  it("keeps the booking-site banner out of ops mode", () => {
    expect(page).toMatch(/\{!isOpsMode && \(?\s*<FleetListingBanner/);
  });

  it("has no untyped vehicles or bookings", () => {
    expect(page).not.toMatch(/:\s*any\b/);
    expect(page).not.toMatch(/\bas any\b/);
    expect(page).not.toMatch(/<any>/);
  });

  it("names the grid and list switch and says which is on", () => {
    const filters = read("components/fleet/FleetFilters.tsx");
    expect(filters).toContain('aria-label="Grid view"');
    expect(filters).toContain('aria-label="List view"');
    expect(filters).toContain("aria-pressed={viewMode === 'grid'}");
    expect(filters).toContain("aria-pressed={viewMode === 'list'}");
  });

  it("draws pricing rows flat, with no box per car and no box around the fill tool", () => {
    const table = read("components/fleet/RateRulesTable.tsx");
    expect(table).toContain("divide-y divide-border/60");
    expect(table).not.toMatch(/<li[\s\S]{0,160}rounded-lg border/);
    expect(table).not.toContain("rounded-lg border bg-muted/30");
    expect(read("components/fleet/TeamPricingDefaults.tsx")).not.toContain("rounded-lg border p-3");
  });

  it("shows no badge for a normal-priority work order", () => {
    const hub = read("components/fleet/MaintenanceHub.tsx");
    expect(hub).not.toMatch(/normal:\s*'/);
    // Round 5: only Urgent gets a badge at all.
    expect(hub).toContain("isUrgent && (");
  });

  it("has one way to add a vehicle on the Photos tab", () => {
    const photos = read("components/photos/PhotoHubTab.tsx");
    expect(photos).not.toMatch(/New Vehicle/);
    expect(photos).not.toContain("AddVehicleFromPhotoWizard");
  });
});
