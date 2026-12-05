/**
 * Council round 12 → 13, area X (fable-A R12-2): labels in the dialogs are sentence case. The six named ones, and
 * a sweep of every <Label>, <FormLabel> and <SelectItem> in dialogs, fleet and inspections: no capital after the
 * first word of a phrase unless it is a proper noun or an abbreviation.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const SRC = resolve(__dirname, "..");
const read = (p: string) => readFileSync(resolve(SRC, p), "utf8");

describe("the six named labels (fable-A R12-2)", () => {
  it.each([
    ["components/dialogs/NewBookingDialog.tsx", "Drop-off location (optional)", "Drop-off Location (optional)"],
    ["components/dialogs/CreateVehicleTaskDialog.tsx", "Notes (optional)", "Notes (Optional)"],
    ["components/dialogs/AddCustomerDialog.tsx", "Driver's license", "Driver's License"],
    ["components/dialogs/EditCustomerDialog.tsx", "Driver's license", "Driver's License"],
    ["components/dialogs/SendMessageDialog.tsx", "Link to booking (optional)", "Link to Booking (Optional)"],
    ["components/inspections/DamageCaptureModal.tsx", "Location on vehicle *", "Location on Vehicle *"],
    ["components/dialogs/DamageReportDialog.tsx", "Total loss, unrepairable", "Total Loss - Unrepairable"],
  ])("%s says %s", (file, now, before) => {
    const src = read(file);
    expect(src).toContain(now);
    expect(src).not.toContain(before);
  });
});

// Proper nouns, product names and abbreviations that keep their capital.
const KEEP = new Set(["Excel", "Google", "Sheets", "QuickBooks", "IIF", "CSV", "PDF", "ID", "VIN", "Stripe", "Payments", "Turo", "Exotiq", "AM", "PM"]);

// Files another agent owns this round (title-case labels there are reported, not fixed here).
const OTHER_OWNER = new Set(["components/dialogs/DocumentUploadDialog.tsx"]);

const files: string[] = [];
for (const dir of ["components/dialogs", "components/fleet", "components/inspections"]) {
  const walk = (d: string) => {
    for (const e of readdirSync(resolve(SRC, d), { withFileTypes: true })) {
      const p = `${d}/${e.name}`;
      if (e.isDirectory()) walk(p);
      else if (p.endsWith(".tsx") && !OTHER_OWNER.has(p)) files.push(p);
    }
  };
  walk(dir);
}

const stripExpressions = (s: string) => {
  let prev = "";
  let out = s;
  while (out !== prev) {
    prev = out;
    out = out.replace(/\{[^{}]*\}/g, "\n");
  }
  return out;
};

describe("label sweep: dialogs, fleet, inspections", () => {
  it("no title case after the first word of a label, a form label or a select option", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const src = read(f);
      for (const m of src.matchAll(/<(Label|FormLabel|SelectItem)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
        const line = src.slice(0, m.index).split("\n").length;
        // Each text run between tags or expressions is its own phrase, and so is each sentence or " - " part.
        const runs = stripExpressions(m[2]).split(/<[^>]*>|\n/).map((t) => t.trim()).filter(Boolean);
        // Text in string literals inside expressions, e.g. a ? "Partner share (%)" : …
        for (const lit of m[2].matchAll(/"([^"{}]+)"/g)) if (/\s/.test(lit[1])) runs.push(lit[1]);
        for (const run of runs) {
          for (const phrase of run.split(/\.\s+| - /)) {
            const words = phrase.match(/[A-Za-z][A-Za-z'’]*/g) ?? [];
            if (words.slice(1).some((w) => /^[A-Z]/.test(w) && !KEEP.has(w))) offenders.push(`${f}:${line}: ${phrase}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
