/**
 * Council round 3, area A2 (customers): the flat list is the default view at every width; cards
 * are the optional view and are kept once chosen.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CUSTOMER_VIEW_STORAGE_KEY, initialCustomerView } from "@/lib/customerBookingDates";

const src = readFileSync(resolve(__dirname, "../components/dashboard/CRMSection.tsx"), "utf8");

describe("customers view", () => {
  it("opens on the list unless the operator chose cards", () => {
    expect(initialCustomerView(null)).toBe("list");
    expect(initialCustomerView(undefined)).toBe("list");
    expect(initialCustomerView("")).toBe("list");
    expect(initialCustomerView("list")).toBe("list");
    expect(initialCustomerView("cards")).toBe("cards");
    expect(initialCustomerView("grid")).toBe("list");
  });

  it("does not decide by window width, and does not read the old key that never held a choice", () => {
    expect(src).not.toMatch(/innerWidth/);
    expect(src).not.toContain("exotiq-crm-view-mode");
    expect(CUSTOMER_VIEW_STORAGE_KEY).not.toBe("exotiq-crm-view-mode");
  });

  it("stores the view only when the operator picks one", () => {
    expect(src.match(/localStorage\.setItem\(/g)).toHaveLength(1);
    expect(src).toContain("chooseViewMode(value as CustomerViewMode)");
  });

  it("gives the card's name link a 40 px target and one size for the three values", () => {
    expect(src).toContain("py-2.5 -my-2.5");
    expect(src).not.toContain('"font-medium text-xs"');
  });

  it("pages like Payments and Fleet: show more, not previous / next", () => {
    expect(src).toContain("<ShowMoreRow");
    expect(src).not.toContain('aria-label="Customer pages"');
  });

  it("uses one header button height", () => {
    expect(src).not.toMatch(/h-10 sm:h-9/);
  });
});
