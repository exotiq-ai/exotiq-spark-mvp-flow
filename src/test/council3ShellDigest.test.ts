import { describe, expect, it } from "vitest";
import { digestDateRange, digestHeading } from "@/lib/dashboardDigestHeading";

// Council round 3: under the "This week" tab an old digest is labelled with its dates and never
// passes for the current week.

describe("digestDateRange", () => {
  it("always carries the year", () => {
    expect(digestDateRange("2026-11-08", "2026-11-15")).toBe("Nov 8 – 15, 2026");
    expect(digestDateRange("2026-11-28", "2026-12-05")).toBe("Nov 28 – Dec 5, 2026");
    expect(digestDateRange("2026-12-28", "2027-01-04")).toBe("Dec 28, 2026 – Jan 4, 2027");
  });

  it("reads a date-only value as that calendar day, whatever the time zone", () => {
    // new Date("2026-11-08") is UTC midnight, which is Nov 7 in the Americas.
    expect(digestDateRange("2026-11-08")).toBe("Nov 8, 2026");
  });

  it("gives the start alone when the end is unknown, and nothing for an unreadable date", () => {
    expect(digestDateRange("2026-11-08", null)).toBe("Nov 8, 2026");
    expect(digestDateRange("2026-11-08", "not a date")).toBe("Nov 8, 2026");
    expect(digestDateRange("not a date", "2026-11-15")).toBeNull();
  });
});

describe("digestHeading", () => {
  it("a current digest is the week it covers", () => {
    expect(digestHeading("2026-11-22", "2026-11-29", false)).toBe("Week of Nov 22 – 29, 2026");
  });

  it("an old digest is called the last digest, never the week", () => {
    const heading = digestHeading("2026-11-08", "2026-11-15", true);
    expect(heading).toBe("Last digest: Nov 8 – 15, 2026");
    expect(heading).not.toMatch(/^Week of/);
  });

  it("an unreadable date is still labelled as not current", () => {
    expect(digestHeading("", null, true)).toBe("Last digest");
  });
});
