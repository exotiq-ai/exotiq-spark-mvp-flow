/**
 * Council look pass, area A2 (customers): a lifetime value is a plain figure in the list. It is not
 * coloured green (green is for state), and it lines up digit under digit.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CustomerListRow } from "@/components/dashboard/CustomerListRow";

const customer = {
  id: "c1",
  full_name: "Test Customer",
  email: "customer@example.com",
  phone: null,
  customer_status: "active",
  lifetime_value: 12500,
  total_bookings: 4,
} as unknown as Parameters<typeof CustomerListRow>[0]["customer"];

describe("customer list row", () => {
  it("shows the lifetime value in the neutral colour with tabular figures", () => {
    render(<CustomerListRow customer={customer} onClick={() => {}} />);
    const figures = screen.getAllByText("$12,500");
    expect(figures.length).toBeGreaterThan(0);
    for (const el of figures) {
      expect(el.className).not.toMatch(/text-success/);
      expect(el.className).toMatch(/tabular-nums/);
    }
  });

  it("is a flat row, not a card that lifts on hover", () => {
    const { container } = render(<CustomerListRow customer={customer} onClick={() => {}} />);
    const row = container.firstElementChild as HTMLElement;
    expect(row.className).not.toMatch(/hover-scale|shadow|rounded-lg|border-primary/);
  });

  it("still opens the profile from the keyboard: the name is a native button", () => {
    const onClick = vi.fn();
    render(<CustomerListRow customer={customer} onClick={onClick} />);
    const [button] = screen.getAllByRole("button", { name: "Open Test Customer profile" });
    expect(button.tagName).toBe("BUTTON");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
