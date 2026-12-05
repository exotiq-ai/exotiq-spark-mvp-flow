/**
 * Council round 6, area A2: one section-title size across the module tabs (opus R5-8) and a phone
 * calendar whose month is not pushed below eight controls (opus R5-9).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8");

describe("section titles are one size (opus R5-8)", () => {
  const files = [
    "components/dashboard/BookEnhanced.tsx",
    "components/dashboard/PaymentTracker.tsx",
    "components/dashboard/InspectionsTab.tsx",
    "components/fleet/FleetPricingTab.tsx",
    "components/fleet/TeamPricingDefaults.tsx",
    "components/photos/PhotoHubTab.tsx",
    "components/photos/PhotoReviewQueue.tsx",
  ];
  it("every h2 under a module tab is text-base font-semibold", () => {
    for (const f of files) {
      const src = read(f);
      const sized = [...src.matchAll(/<h2[^>]*className="([^"]*)"/g)].map((m) => m[1]);
      for (const cls of sized) {
        expect(cls, `${f}: ${cls}`).not.toMatch(/(^|\s)(sm:)?text-(sm|lg|xl)(\s|$)/);
      }
    }
  });

  it("the overview's collapsible lists title themselves at the same size", () => {
    // Round 7 replaced the selector into the shared section with a `.section-title` h2
    // (src/components/dashboard/CollapsibleListSection.tsx; see council7A2Screens.test.tsx).
    for (const f of ["UpcomingBookingsCard", "PreviousBookingsCard"]) {
      expect(read(`components/dashboard/${f}.tsx`)).toContain("<CollapsibleListSection");
    }
    expect(read("components/dashboard/CollapsibleListSection.tsx")).toContain('<h2 className="section-title">');
  });
});

describe("phone calendar (opus R5-9)", () => {
  const src = read("components/dashboard/BookingCalendar.tsx");
  it("folds the car filter, search, chips and export into one Filters disclosure below sm", () => {
    expect(src).toContain('aria-controls="calendar-filters"');
    expect(src).toContain("aria-expanded={phoneFiltersOpen}");
    expect(src).toContain(`id="calendar-filters" className={cn(phoneFiltersOpen ? 'block' : 'hidden', 'sm:block')}`);
    // The Filters button shows how many are on.
    expect(src).toContain("activeFilterCount > 0");
    // Export sits beside the view switch only from sm.
    expect(src).toMatch(/hidden sm:inline-flex flex-shrink-0`\} onClick=\{handleExportCalendar\}/);
  });
});
