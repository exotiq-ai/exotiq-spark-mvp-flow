/**
 * Council round 7, area A2: every section title in Bookings and Fleet is the shared `.section-title` h2
 * in one typeface (opus R6-5); the phone Payments search placeholder fits (opus R6-3, sonnet R6-3); a
 * customer row is one target, however short the name (sonnet R6-3).
 */
import React from "react";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { CollapsibleListSection } from "@/components/dashboard/CollapsibleListSection";
import { CustomerListRow } from "@/components/dashboard/CustomerListRow";
import type { Database } from "@/integrations/supabase/types";

const read = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8");

describe("section titles use the shared class (opus R6-5)", () => {
  const files = [
    "components/dashboard/BookEnhanced.tsx",
    "components/dashboard/PaymentTracker.tsx",
    "components/dashboard/InspectionsTab.tsx",
    "components/fleet/TaskQueue.tsx",
    "components/fleet/FleetPricingTab.tsx",
    "components/fleet/TeamPricingDefaults.tsx",
    "components/photos/PhotoHubTab.tsx",
    "components/photos/PhotoReviewQueue.tsx",
  ];

  it("no section h2 hand-sets its size", () => {
    for (const f of files) {
      const src = read(f);
      expect(src, f).not.toMatch(/<h2[^>]*className="[^"]*text-base font-semibold/);
      expect(src, f).toContain("section-title");
    }
  });

  it("the overview's three lists draw their titles as h2s, with no selector into a shared component", () => {
    for (const f of ["UpcomingBookingsCard", "PreviousBookingsCard"]) {
      const src = read(`components/dashboard/${f}.tsx`);
      expect(src).toContain("<CollapsibleListSection");
      expect(src).not.toContain("span:first-child");
      expect(src).not.toContain("CollapsibleSection ");
    }
    // Pending approval's title is a heading too.
    expect(read("components/dashboard/BookEnhanced.tsx")).toMatch(/<h2 className="section-title">\s*<CollapsibleTrigger/);
  });

  it("the collapsible list's title is a section-title h2 whose button toggles the list", () => {
    render(
      <CollapsibleListSection title="Completed bookings" summary="3 · $900 in rentals" defaultOpen={false}>
        <p>Row</p>
      </CollapsibleListSection>,
    );
    const heading = screen.getByRole("heading", { level: 2, name: /Completed bookings/ });
    expect(heading.className).toContain("section-title");
    const toggle = screen.getByRole("button", { name: /Completed bookings/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Row")).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Row")).toBeInTheDocument();
    // The summary is body text, not the display face.
    expect(screen.getByText("3 · $900 in rentals").className).toContain("font-sans");
  });
});

describe("phone Payments search (opus R6-3, sonnet R6-3)", () => {
  it("uses a placeholder that fits a 375 px field", () => {
    const src = read("components/dashboard/PaymentTracker.tsx");
    expect(src).toContain('placeholder="Search payments"');
    expect(src).not.toContain("Search customer, booking ref, vehicle");
  });
});

describe("customer row is one target (sonnet R6-3)", () => {
  type Customer = Database["public"]["Tables"]["customers"]["Row"];
  const customer = {
    id: "c1",
    full_name: "Test",
    email: "test@example.com",
    lifetime_value: 0,
    customer_status: "active",
  } as unknown as Customer;

  it("stretches the name button over the whole row at every width", () => {
    const { container } = render(<CustomerListRow customer={customer} onClick={() => {}} />);
    const row = container.firstElementChild as HTMLElement;
    expect(row.className).toMatch(/(^|\s)relative(\s|$)/);
    for (const button of screen.getAllByRole("button", { name: "Open Test profile" })) {
      expect(button.className).toContain("after:absolute");
      expect(button.className).toContain("after:inset-0");
    }
  });
});
