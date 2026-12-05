/**
 * Council round 4, area A2 (fleet): the rules behind the cards.
 * - A car that cannot be rented never offers a handover status ("Mark ready for pickup").
 * - A task count is red only when one of the car's open tasks is overdue or urgent.
 * - The line under a car's name is dropped when the name already carries the model and year.
 */
import { describe, expect, it } from "vitest";
import { opsStatusChoices, vehicleSubtitle, vehicleTaskSummary } from "@/lib/fleetCardStatus";
import { OPS_STATUS_CONFIG } from "@/hooks/useVehicleOpsStatus";

const available = { isRetired: false, isOutOfService: false };

describe("opsStatusChoices", () => {
  it("keeps every next status for a car that can be rented", () => {
    expect(opsStatusChoices(OPS_STATUS_CONFIG.clean_ready.nextStates, available)).toEqual(["check_out_ready"]);
    expect(opsStatusChoices(OPS_STATUS_CONFIG.check_out_ready.nextStates, available)).toEqual(["renter_has"]);
  });

  it("never offers a handover for an out-of-service car", () => {
    const oos = { isRetired: false, isOutOfService: true };
    expect(opsStatusChoices(OPS_STATUS_CONFIG.clean_ready.nextStates, oos)).toEqual([]);
    expect(opsStatusChoices(OPS_STATUS_CONFIG.check_out_ready.nextStates, oos)).toEqual([]);
    // Lot work still makes sense while the car is in the shop.
    expect(opsStatusChoices(OPS_STATUS_CONFIG.pending_inspection.nextStates, oos)).toEqual([
      "needs_wash",
      "needs_fuel",
      "clean_ready",
    ]);
  });

  it("offers nothing for a retired car", () => {
    expect(opsStatusChoices(OPS_STATUS_CONFIG.needs_wash.nextStates, { isRetired: true, isOutOfService: false })).toEqual([]);
  });
});

describe("vehicleTaskSummary", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  const task = (over: Partial<{ vehicle_id: string; status: string; priority: string; due_at: string | null }>) => ({
    vehicle_id: "car-1",
    status: "pending",
    priority: "normal",
    due_at: null,
    ...over,
  });

  it("counts open tasks and marks none as needing attention when all are routine", () => {
    const s = vehicleTaskSummary([task({}), task({ due_at: "2026-12-03T09:00:00Z" })], now);
    expect(s["car-1"]).toEqual({ count: 2, needsAttention: false });
  });

  it("marks a car whose task is overdue or urgent", () => {
    expect(vehicleTaskSummary([task({ due_at: "2026-12-01T09:00:00Z" })], now)["car-1"].needsAttention).toBe(true);
    expect(vehicleTaskSummary([task({ priority: "urgent" })], now)["car-1"].needsAttention).toBe(true);
  });

  it("ignores finished tasks", () => {
    const s = vehicleTaskSummary(
      [task({ status: "completed", priority: "urgent" }), task({ status: "cancelled", due_at: "2026-11-01T00:00:00Z" })],
      now,
    );
    expect(s["car-1"]).toBeUndefined();
  });
});

describe("vehicleSubtitle repeats", () => {
  it("drops the line when the name already carries the year and model", () => {
    expect(
      vehicleSubtitle("2024 Mercedes-AMG GT", { year: 2024, make: "Mercedes-Benz", model: "AMG GT" }),
    ).toBeNull();
  });

  it("still adds the year when the name has the model but not the year", () => {
    expect(vehicleSubtitle("Acme Roadster GT", { year: 2024, make: "Acme", model: "Roadster GT" })).toBe("2024");
  });
});

describe("workOrderStatusLabel", () => {
  it("names every work-order status in sentence case", async () => {
    const { workOrderStatusLabel } = await import("@/lib/workOrderLabels");
    expect(workOrderStatusLabel("in_progress")).toBe("In progress");
    expect(workOrderStatusLabel("blocked_parts")).toBe("Blocked: parts");
    expect(workOrderStatusLabel("blocked_vendor")).toBe("Blocked: vendor");
    expect(workOrderStatusLabel("qa_review")).toBe("QA review");
    expect(workOrderStatusLabel("new")).toBe("New");
    expect(workOrderStatusLabel("some_new_key")).toBe("Some new key");
  });
});
