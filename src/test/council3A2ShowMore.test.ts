/**
 * Council round 3, area A2: one "Show N more" pattern for Payments, Customers, Fleet and Pricing.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SHOW_MORE_STEP, showMoreCountFor, showMoreSlice } from "@/lib/showMore";

const items = Array.from({ length: 54 }, (_, i) => ({ id: `car-${i}` }));

describe("show more paging", () => {
  it("mounts 24 at first and offers the next 24", () => {
    expect(SHOW_MORE_STEP).toBe(24);
    const r = showMoreSlice(items, SHOW_MORE_STEP);
    expect(r.shown).toHaveLength(24);
    expect(r.remaining).toBe(30);
    expect(r.nextStep).toBe(24);
  });

  it("offers only what is left on the last step", () => {
    const r = showMoreSlice(items, 48);
    expect(r.shown).toHaveLength(48);
    expect(r.remaining).toBe(6);
    expect(r.nextStep).toBe(6);
  });

  it("has nothing more to show once every row is mounted", () => {
    expect(showMoreSlice(items, 72)).toMatchObject({ remaining: 0, nextStep: 0 });
    expect(showMoreSlice([], 24)).toEqual({ shown: [], remaining: 0, nextStep: 0 });
  });

  it("never hides a row with unsaved edits, and keeps the list order", () => {
    const edited = new Set(["car-40", "car-3", "car-53"]);
    const r = showMoreSlice(items, 24, { keep: (v) => edited.has(v.id) });
    expect(r.shown).toHaveLength(26);
    expect(r.shown.slice(-2).map((v) => v.id)).toEqual(["car-40", "car-53"]);
    expect(r.shown[3].id).toBe("car-3");
    expect(r.remaining).toBe(28);
    expect(r.nextStep).toBe(24);
  });

  it("knows how many rows to mount to reach a given row", () => {
    expect(showMoreCountFor(0)).toBe(24);
    expect(showMoreCountFor(23)).toBe(24);
    expect(showMoreCountFor(24)).toBe(48);
    expect(showMoreCountFor(30, 25)).toBe(50);
  });
});

describe("the four lists use it", () => {
  const read = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8");

  it.each([
    "components/fleet/FleetPageEnhanced.tsx",
    "components/fleet/RateRulesTable.tsx",
    "components/dashboard/CRMSection.tsx",
    "components/dashboard/PaymentTracker.tsx",
  ])("%s", (file) => {
    const src = read(file);
    expect(src).toContain("showMoreSlice(");
    expect(src).toContain("<ShowMoreRow");
  });

  it("keeps a pricing row with unsaved edits mounted", () => {
    expect(read("components/fleet/RateRulesTable.tsx")).toMatch(/keep:\s*\(v\)\s*=>\s*changedIds\.has\(v\.id\)/);
  });
});
