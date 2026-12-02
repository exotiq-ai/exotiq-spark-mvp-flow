/**
 * Council round 3, area A2: a 768 px tablet is a touch device, so compact control sizes start at
 * `lg:`; and headings and buttons are written in sentence case.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(__dirname, "../..");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const dashboardFiles = [
  "BookEnhanced.tsx",
  "BookingCalendar.tsx",
  "PaymentTracker.tsx",
  "CRMSection.tsx",
  "CustomerListRow.tsx",
  "InspectionsTab.tsx",
  "UpcomingBookingsCard.tsx",
  "PreviousBookingsCard.tsx",
  "ShowMoreRow.tsx",
].map((f) => join(root, "src/components/dashboard", f));

const files = [
  ...dashboardFiles,
  ...["fleet", "photos", "inspections", "dialogs"].flatMap((d) => walk(join(root, "src/components", d))),
].filter((f) => /\.tsx$/.test(f));

const rel = (f: string) => f.replace(root + "/", "");

function hits(test: (line: string) => boolean, only: string[] = files): string[] {
  return only.flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .map((line, i) => (test(line) ? `${rel(file)}:${i + 1}` : null))
      .filter((x): x is string => x !== null),
  );
}

describe("touch sizing", () => {
  it("covers the area's files", () => {
    expect(files.length).toBeGreaterThan(60);
  });

  it("does not shrink a control to pointer size at sm or md", () => {
    // h-6 … h-9 and min-h-0 / min-h-[32px] are the compact control sizes; from sm: or md: they
    // would reach a 768 px tablet. (Layout sizes such as sm:h-16 thumbnails are not controls.)
    const compact = /\b(?:sm|md):(?:h-(?:6|7|8|9)|min-h-0|min-h-\[(?:2\d|3\d)px\])(?![\w-])/;
    expect(hits((l) => compact.test(l))).toEqual([]);
  });

  it("keeps the main screens free of fixed 24–32 px buttons", () => {
    const main = files.filter((f) =>
      /dashboard\/(BookEnhanced|PaymentTracker|CRMSection|InspectionsTab)\.tsx$|fleet\/(FleetPageEnhanced|FleetVehicleCard|FleetFilters|FleetListingBanner|TaskQueue|MaintenanceHub|RateRulesTable|VehicleTasksList)\.tsx$|photos\/PhotoHubTab\.tsx$/.test(
        f,
      ),
    );
    expect(main.length).toBe(13);
    const small = /<(?:Button|button)\b[^>]*className=(?:"|\{`|\{cn\(')[^>]*(?<![:\w-])h-(?:6|7|8)\b(?! w-)/;
    expect(hits((l) => small.test(l) && !/lg:h-/.test(l) && !/before:/.test(l), main)).toEqual([]);
  });
});

describe("sentence case", () => {
  const TITLE_CASE = [
    "Upcoming Bookings",
    "Completed Bookings",
    "New Booking",
    "New Work Order",
    "Create Work Order",
    "Bulk Upload",
    "Review Queue",
    "Clean Up",
    "My Tasks",
    "Unassigned Tasks",
    "Add Vehicle",
    "New Vehicle",
    "Add Customer",
    "Clear Filters",
    "Returns Soon",
    "All Vehicles",
    "Hold Active",
    "Deposit Paid",
    "Capture Hold",
    "Release Hold",
    "Issue Refund",
    "Collect Balance",
    "Pending Review",
    "Out of Service",
    "Fleet Management",
    "Edit Vehicle",
    "Edit Pricing",
    "Create Task",
    "View Details",
    "Daily Rate",
    "Last Updated",
  ];

  it.each(TITLE_CASE)('has no "%s" left in a heading, button or label', (phrase) => {
    // Comments and identifiers are not copy: only quoted strings and JSX text are checked.
    const inCopy = new RegExp(`(?:>|"|'|\`|^\\s*)${phrase.replace(/ /g, " ")}(?:<|"|'|\`|\\s*$|…)`);
    expect(hits((l) => !/^\s*(?:\/\/|\*|\{\/\*|import\b)/.test(l) && inCopy.test(l))).toEqual([]);
  });

  it("writes no uppercase eyebrow labels on the fleet screens", () => {
    const fleet = files.filter((f) => /components\/fleet\//.test(f));
    expect(hits((l) => /\buppercase\b/.test(l), fleet)).toEqual([]);
  });
});
