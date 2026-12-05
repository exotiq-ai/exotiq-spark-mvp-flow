/**
 * Council round 4, area A2 (customers):
 * - "Active" is the normal state and gets no badge; VIP, Flagged and Inactive are the exceptions.
 * - The list row keeps its data in the accessibility tree: the row has no label that replaces it,
 *   and the name is the button that opens the profile.
 * - The table layout starts at lg; a 768 px tablet gets the stacked row, where no name is cut and a
 *   label never splits from its value.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, fireEvent } from "@testing-library/react";
import { customerStatusBadge } from "@/lib/customerStatus";
import { CustomerListRow } from "@/components/dashboard/CustomerListRow";

const customer = (over: Record<string, unknown> = {}) =>
  ({
    id: "c1",
    full_name: "Sample Renter With A Fairly Long Name",
    email: "sample.renter@example.com",
    phone: null,
    customer_status: "active",
    lifetime_value: 850,
    total_bookings: 2,
    ...over,
  }) as unknown as Parameters<typeof CustomerListRow>[0]["customer"];

describe("customerStatusBadge", () => {
  it("shows nothing for an active customer", () => {
    expect(customerStatusBadge("active")).toBeNull();
    expect(customerStatusBadge(null)).toBeNull();
    expect(customerStatusBadge("")).toBeNull();
  });

  it("names the exceptions in sentence case", () => {
    expect(customerStatusBadge("vip")?.label).toBe("VIP");
    expect(customerStatusBadge("blacklisted")?.label).toBe("Flagged");
    expect(customerStatusBadge("inactive")?.label).toBe("Inactive");
  });
});

describe("customer list row", () => {
  it("has no Active badge", () => {
    render(<CustomerListRow customer={customer()} onClick={() => {}} />);
    expect(screen.queryByText("Active")).not.toBeInTheDocument();
  });

  it("shows Flagged for a flagged customer, never the stored key", () => {
    render(<CustomerListRow customer={customer({ customer_status: "blacklisted" })} onClick={() => {}} />);
    expect(screen.getAllByText("Flagged").length).toBeGreaterThan(0);
    expect(screen.queryByText(/blacklisted/i)).not.toBeInTheDocument();
  });

  it("keeps its figures readable: the row is not one labelled button", () => {
    const { container } = render(<CustomerListRow customer={customer()} onClick={() => {}} />);
    const row = container.firstElementChild as HTMLElement;
    expect(row.getAttribute("role")).toBeNull();
    expect(row.getAttribute("aria-label")).toBeNull();
    const open = screen.getAllByRole("button", { name: /Sample Renter With A Fairly Long Name/ });
    expect(open.length).toBeGreaterThan(0);
  });

  it("opens the profile from the name button and from the row", () => {
    const onClick = vi.fn();
    const { container } = render(<CustomerListRow customer={customer()} onClick={onClick} />);
    fireEvent.click(screen.getAllByRole("button", { name: /Sample Renter/ })[0]);
    expect(onClick).toHaveBeenCalledTimes(1);
    fireEvent.click(container.firstElementChild as HTMLElement);
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("switches to the table at lg, wraps the name, and keeps each label with its value", () => {
    const src = readFileSync(resolve(__dirname, "../components/dashboard/CustomerListRow.tsx"), "utf8");
    expect(src).toContain("hidden lg:grid");
    expect(src).toContain("lg:hidden");
    expect(src).not.toMatch(/\bmd:(grid|hidden)\b/);
    expect(src).toContain("whitespace-nowrap");
    const crm = readFileSync(resolve(__dirname, "../components/dashboard/CRMSection.tsx"), "utf8");
    expect(crm).toContain("hidden lg:grid grid-cols-12");
    expect(crm).not.toMatch(/>Active</);
  });
});
