/**
 * Council look pass, area A2 (fleet): which figures the Inspections and Photos tabs put in their
 * summary rail. A figure with nothing to say is left out; a rail with nothing to say is not drawn.
 */
import { describe, it, expect } from "vitest";
import { inspectionKpis, photoKpis, photoQualityHint } from "@/lib/fleetTabKpis";

describe("inspections summary", () => {
  it("draws nothing while there is nothing to count", () => {
    expect(inspectionKpis({ total: 0, pendingReview: 0, damageCount: 0, avgTime: "-" })).toEqual([]);
  });

  it("leaves out the average time until one inspection has been timed", () => {
    const items = inspectionKpis({ total: 3, pendingReview: 1, damageCount: 0, avgTime: "-" });
    expect(items.map((i) => i.key)).toEqual(["inspections-month", "pending-review", "damage-items"]);
    expect(items[2].value).toBe("0");
  });

  it("shows four figures at most, with the average time last", () => {
    const items = inspectionKpis({ total: 3, pendingReview: 1, damageCount: 2, avgTime: "~12 min" });
    expect(items).toHaveLength(4);
    expect(items[3]).toMatchObject({ key: "avg-time", value: "~12 min" });
  });

  it("still shows the rail when nothing was started this month but a review is waiting", () => {
    const items = inspectionKpis({ total: 0, pendingReview: 2, damageCount: 0, avgTime: "-" });
    expect(items.map((i) => i.value)).toEqual(["0", "2", "0"]);
  });
});

describe("photos summary", () => {
  const base = { totalPhotos: 1240, vehiclesWithPhotos: 12, heroPhotos: 9, averageQualityScore: 82 };

  it("draws nothing before the first photo", () => {
    expect(photoKpis({ ...base, totalPhotos: 0 }, 14)).toEqual([]);
  });

  it("says how many of the fleet's vehicles are covered", () => {
    const items = photoKpis(base, 14);
    expect(items).toHaveLength(4);
    expect(items[0].value).toBe("1,240");
    expect(items[1]).toMatchObject({ value: "12", hint: "of 14" });
    expect(items[2]).toMatchObject({ value: "9", hint: "of 14" });
  });

  it("leaves the quality score out until a photo has been scored", () => {
    const items = photoKpis({ ...base, averageQualityScore: 0 }, 14);
    expect(items.map((i) => i.key)).toEqual(["photos", "vehicles-with-photos", "hero-photos"]);
  });

  it("colours the quality score only when it is poor", () => {
    expect(photoKpis(base, 14)[3].tone).toBe("default");
    expect(photoKpis({ ...base, averageQualityScore: 49 }, 14)[3].tone).toBe("danger");
    expect(photoKpis({ ...base, averageQualityScore: 50 }, 14)[3].tone).toBe("default");
  });

  it("words the advice by score", () => {
    expect(photoQualityHint(80)).toMatch(/excellent/i);
    expect(photoQualityHint(79)).toMatch(/good/i);
    expect(photoQualityHint(20)).toMatch(/retaking/i);
  });
});
