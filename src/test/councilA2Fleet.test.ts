/**
 * Council round 1, area A2 (fleet): moving several cars to Trash, and how a late work order reads.
 */
import { describe, it, expect, vi } from "vitest";
import { trashVehiclesInBatch, batchTrashSummary } from "@/lib/fleetBatchTrash";
import { workOrderDueLabel, workOrderPriorityLabel } from "@/lib/workOrderLabels";
import { INSPECTION_COPY, inspectionKindLabel } from "@/lib/inspectionLabels";

describe("batch move to Trash", () => {
  it("sends every car through the single-car Trash call and reports which ones failed", async () => {
    const trashOne = vi.fn(async (id: string) =>
      id === "v2" ? { ok: false, error: "Has upcoming bookings" } : { ok: true },
    );
    const result = await trashVehiclesInBatch(["v1", "v2", "v3"], trashOne);
    expect(trashOne).toHaveBeenCalledTimes(3);
    expect(result.trashed).toEqual(["v1", "v3"]);
    expect(result.failed).toEqual([{ id: "v2", error: "Has upcoming bookings" }]);
  });

  it("treats a thrown error as a failure for that car only", async () => {
    const trashOne = vi.fn(async (id: string) => {
      if (id === "v1") throw new Error("network");
      return { ok: true };
    });
    const result = await trashVehiclesInBatch(["v1", "v2"], trashOne);
    expect(result.trashed).toEqual(["v2"]);
    expect(result.failed.map((f) => f.id)).toEqual(["v1"]);
  });

  it("words the outcome with the right plural", () => {
    expect(batchTrashSummary({ trashed: ["a"], failed: [] })).toBe("1 vehicle moved to Trash.");
    expect(batchTrashSummary({ trashed: ["a", "b"], failed: [] })).toBe("2 vehicles moved to Trash.");
    expect(batchTrashSummary({ trashed: ["a"], failed: [{ id: "b" }] })).toBe(
      "1 vehicle moved to Trash. 1 could not be moved and is still selected.",
    );
    expect(batchTrashSummary({ trashed: [], failed: [{ id: "a" }, { id: "b" }] })).toBe(
      "No vehicles were moved. 2 could not be moved and are still selected.",
    );
  });
});

describe("work order labels", () => {
  const now = new Date("2026-03-10T12:00:00Z");

  it("says how long a work order is overdue, without 'ago'", () => {
    expect(workOrderDueLabel("2025-10-08T12:00:00Z", true, now)).toBe("5 months overdue");
    expect(workOrderDueLabel("2026-03-08T12:00:00Z", true, now)).toBe("2 days overdue");
  });

  it("says when an open work order is due", () => {
    expect(workOrderDueLabel("2026-03-13T12:00:00Z", false, now)).toBe("Due in 3 days");
  });

  it("gives priorities a proper label", () => {
    expect(workOrderPriorityLabel("urgent")).toBe("Urgent");
    expect(workOrderPriorityLabel("normal")).toBe("Normal");
    expect(workOrderPriorityLabel("low")).toBe("Low");
    expect(workOrderPriorityLabel("some_new_value")).toBe("Some new value");
    expect(workOrderPriorityLabel(null)).toBe("Normal");
  });
});

describe("inspection wording", () => {
  it("names each start card by the job, and neither description contradicts its title", () => {
    expect(INSPECTION_COPY.check_in.title).toBe("Handover inspection");
    expect(INSPECTION_COPY.check_in.description).toMatch(/before the renter takes it/i);
    expect(INSPECTION_COPY.check_in.description).not.toMatch(/return|comes back|arriv/i);
    expect(INSPECTION_COPY.check_out.title).toBe("Return inspection");
    expect(INSPECTION_COPY.check_out.description).toMatch(/comes back/i);
    expect(INSPECTION_COPY.check_out.description).not.toMatch(/handover|depart/i);
  });

  it("labels a saved inspection from its type, which means the same in both inspection flows", () => {
    expect(inspectionKindLabel("pre_rental")).toBe("Handover");
    expect(inspectionKindLabel("post_rental")).toBe("Return");
    expect(inspectionKindLabel("routine")).toBe("Inspection");
    expect(inspectionKindLabel(null)).toBe("Inspection");
  });
});
