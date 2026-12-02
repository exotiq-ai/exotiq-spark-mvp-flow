/**
 * Council round 1, area A2 (customers): "Last booking" must never show a date in the future.
 */
import { describe, it, expect } from "vitest";
import { splitCustomerBookingDates, pageCount, pageSlice } from "@/lib/customerBookingDates";

const now = new Date("2026-03-10T12:00:00Z");

describe("customer last / next booking", () => {
  it("keeps the latest past start as last and the earliest future start as next", () => {
    const { last, next } = splitCustomerBookingDates(
      [
        { customer_id: "c1", start_date: "2026-01-05T10:00:00Z" },
        { customer_id: "c1", start_date: "2026-02-20T10:00:00Z" },
        { customer_id: "c1", start_date: "2026-04-01T10:00:00Z" },
        { customer_id: "c1", start_date: "2026-03-15T10:00:00Z" },
      ],
      now,
    );
    expect(last.c1).toBe("2026-02-20T10:00:00Z");
    expect(next.c1).toBe("2026-03-15T10:00:00Z");
  });

  it("gives a customer with only upcoming bookings no last booking", () => {
    const { last, next } = splitCustomerBookingDates(
      [{ customer_id: "c2", start_date: "2026-04-04T10:00:00Z" }],
      now,
    );
    expect(last.c2).toBeUndefined();
    expect(next.c2).toBe("2026-04-04T10:00:00Z");
  });

  it("skips bookings with no customer or no usable date", () => {
    const { last, next } = splitCustomerBookingDates(
      [
        { customer_id: null, start_date: "2026-01-05T10:00:00Z" },
        { customer_id: "c3", start_date: "not a date" },
      ],
      now,
    );
    expect(Object.keys(last)).toEqual([]);
    expect(Object.keys(next)).toEqual([]);
  });
});

describe("list paging", () => {
  it("counts pages and slices one page at a time", () => {
    const items = Array.from({ length: 142 }, (_, i) => i);
    expect(pageCount(items.length, 24)).toBe(6);
    expect(pageSlice(items, 0, 24)).toHaveLength(24);
    expect(pageSlice(items, 5, 24)).toEqual(items.slice(120));
    expect(pageCount(0, 24)).toBe(1);
  });

  it("clamps a page that no longer exists after filtering", () => {
    const items = [1, 2, 3];
    expect(pageSlice(items, 9, 24)).toEqual([1, 2, 3]);
    expect(pageSlice(items, -1, 24)).toEqual([1, 2, 3]);
  });
});
