/**
 * Council look pass, area A2 (bookings, customers, fleet and their dialogs): colours come from the
 * design tokens. No literal Tailwind palette classes for brand or state, and the old violet "accent"
 * is not used as a surface, border or text colour (orange `accent` is for Rari / AI marks only).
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
  "PaymentDueBanner.tsx",
  "CRMSection.tsx",
  "CustomerListRow.tsx",
  "InspectionsTab.tsx",
  "ModulePagination.tsx",
].map((f) => join(root, "src/components/dashboard", f));

const files = [
  ...dashboardFiles,
  ...["fleet", "photos", "inspections", "dialogs"].flatMap((d) => walk(join(root, "src/components", d))),
  join(root, "src/lib/bookingStatus.ts"),
].filter((f) => /\.tsx?$/.test(f));

const LITERAL_PALETTE =
  /\b(?:purple|violet|indigo|blue|emerald|teal|amber|orange|green|red|yellow|cyan|sky|rose|pink|fuchsia|lime|slate|gray|zinc)-(?:50|[1-9]00|950)\b/;

/** `accent` as a colour utility, other than the readable orange text token. */
const ACCENT_UTILITY = /\b(?:bg|text|border|ring|from|to|via|fill|stroke)-accent(?!-text)\b/;

/** The one allowed use: a faint orange tint behind an AI mark. */
const ACCENT_ALLOWED = [/QuickPriceEditorDialog\.tsx$/];

describe("A2 screens use colour tokens", () => {
  it("covers the area's files", () => {
    expect(files.length).toBeGreaterThan(60);
  });

  it("has no literal palette classes", () => {
    const hits = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .map((line, i) => (LITERAL_PALETTE.test(line) ? `${file.replace(root + "/", "")}:${i + 1}` : null))
        .filter((x): x is string => x !== null),
    );
    expect(hits).toEqual([]);
  });

  it("does not use accent as a neutral or brand colour", () => {
    const hits = files
      .filter((file) => !ACCENT_ALLOWED.some((re) => re.test(file)))
      .flatMap((file) =>
        readFileSync(file, "utf8")
          .split("\n")
          .map((line, i) => (ACCENT_UTILITY.test(line) ? `${file.replace(root + "/", "")}:${i + 1}` : null))
          .filter((x): x is string => x !== null),
      );
    expect(hits).toEqual([]);
  });

  it("writes status colours on words with the readable text tokens", () => {
    const bare = /\btext-(?:success|warning|destructive)(?![-/a-z])/;
    // Icons drawn over the black camera view or over a photo keep the bright fill colour: the
    // darker text token is made for light surfaces and would not show there.
    const onImagery: [RegExp, string][] = [
      [/inspections\/CameraViewfinder\.tsx$/, "h-12 w-12 text-warning mb-4"],
      [/photos\/VehiclePhotoManager\.tsx$/, "'h-4 w-4 text-warning',"],
    ];
    const hits = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .map((line, i) => {
          if (!bare.test(line)) return null;
          if (onImagery.some(([re, text]) => re.test(file) && line.includes(text))) return null;
          return `${file.replace(root + "/", "")}:${i + 1}`;
        })
        .filter((x): x is string => x !== null),
    );
    expect(hits).toEqual([]);
  });
});

describe("A2 page headers", () => {
  const bookings = readFileSync(join(root, "src/components/dashboard/BookEnhanced.tsx"), "utf8");
  const customers = readFileSync(join(root, "src/components/dashboard/CRMSection.tsx"), "utf8");

  it("puts the Bookings title and New Booking above the tabs, so all three tabs share them", () => {
    const tabs = bookings.indexOf("<ModuleTabs");
    expect(tabs).toBeGreaterThan(-1);
    // The shared ModuleHeader draws the visible h1; take the one in the main render, below the loading state.
    const title = bookings.lastIndexOf('<ModuleHeader title="Bookings"');
    const button = bookings.indexOf('data-testid="new-booking-button"');
    expect(title).toBeGreaterThan(-1);
    expect(title).toBeLessThan(tabs);
    expect(button).toBeGreaterThan(-1);
    expect(button).toBeLessThan(tabs);
    expect(bookings).not.toMatch(/sr-only[^>]*>Bookings</);
    // One New Booking button, not one per tab.
    expect(bookings.split('data-testid="new-booking-button"')).toHaveLength(2);
  });

  it("gives Customers a visible title", () => {
    expect(customers).toContain('<ModuleHeader title="Customers"');
    expect(customers).not.toMatch(/sr-only[^>]*>Customers</);
  });

  it("drops the tab titles that only repeated the tab name", () => {
    const maintenance = readFileSync(join(root, "src/components/fleet/MaintenanceHub.tsx"), "utf8");
    const photos = readFileSync(join(root, "src/components/photos/PhotoHubTab.tsx"), "utf8");
    expect(maintenance).not.toContain("Maintenance Hub");
    expect(photos).not.toMatch(/>\s*Photo Hub\s*</);
  });
});
