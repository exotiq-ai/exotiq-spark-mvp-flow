/**
 * Council round 4, area A2 (bookings overview and calendar):
 * - "Pending approval" opens expanded when it holds a short list.
 * - Today's schedule, Upcoming and Completed are one flat surface with even padding, not three boxes.
 * - The calendar marks today once.
 * - The "More booking actions" half of the split button is 40 px wide on touch widths.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pendingApprovalsStartOpen } from "@/lib/pendingApprovals";

const read = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8");

describe("pending approvals", () => {
  it("opens for one to three bookings and stays closed for none or a long list", () => {
    expect(pendingApprovalsStartOpen(0)).toBe(false);
    expect(pendingApprovalsStartOpen(1)).toBe(true);
    expect(pendingApprovalsStartOpen(3)).toBe(true);
    expect(pendingApprovalsStartOpen(4)).toBe(false);
  });

  it("is used for the bar's first state", () => {
    expect(read("components/dashboard/BookEnhanced.tsx")).toContain("useState(() => pendingApprovalsStartOpen(");
  });
});

describe("overview sections", () => {
  const book = read("components/dashboard/BookEnhanced.tsx");

  it("draws the three lists in one surface with even padding", () => {
    expect(book).toContain('className="divide-y divide-border/60 overflow-hidden"');
    expect(book).not.toContain('<Card variant="flat" className="p-4 sm:p-6">');
    for (const f of ["UpcomingBookingsCard", "PreviousBookingsCard"]) {
      // Round 7: the lists use CollapsibleListSection, which draws no box of its own.
      expect(read(`components/dashboard/${f}.tsx`)).toContain("<CollapsibleListSection");
    }
    expect(read("components/dashboard/CollapsibleListSection.tsx")).not.toMatch(/rounded-(lg|xl)|(^|\s)border(\s|")/);
  });

  it("gives the split button's menu half a 40 px width below lg", () => {
    expect(book).toMatch(/aria-label="More booking actions"[\s\S]{0,200}w-10 px-0 lg:w-auto lg:px-2/);
  });
});

describe("calendar", () => {
  it("marks today with the circle only, not a second rule", () => {
    const cal = read("components/dashboard/BookingCalendar.tsx");
    expect(cal).not.toContain("border-b-primary");
    expect(cal).not.toContain("border-primary/50 bg-primary/5");
  });
});
