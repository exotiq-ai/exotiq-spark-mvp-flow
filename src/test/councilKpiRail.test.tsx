import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { KpiRail, kpiCellNeedsTopRule, kpiRailColumns } from "@/components/common/KpiRail";

describe("KpiRail", () => {
  it("renders each figure with its label and hint as a described list", () => {
    render(
      <KpiRail
        label="Payment totals"
        items={[
          { key: "outstanding", label: "Outstanding", value: "$4,250", hint: "12 bookings" },
          { key: "overdue", label: "Overdue", value: "$900", tone: "danger" },
        ]}
      />,
    );

    const list = screen.getByLabelText("Payment totals");
    expect(list.tagName).toBe("DL");
    expect(screen.getByText("$4,250").tagName).toBe("DD");
    expect(screen.getByText("Outstanding").tagName).toBe("DT");
    expect(screen.getByText("12 bookings")).toBeInTheDocument();
  });

  it("colours a figure only when a tone is given, using the text-safe tokens", () => {
    render(
      <KpiRail
        label="Totals"
        items={[
          { key: "plain", label: "Plain", value: "7" },
          { key: "late", label: "Late", value: "3", tone: "danger" },
          { key: "soon", label: "Soon", value: "2", tone: "warning" },
        ]}
      />,
    );

    expect(screen.getByText("7").className).toContain("text-foreground");
    expect(screen.getByText("3").className).toContain("text-destructive-text");
    expect(screen.getByText("2").className).toContain("text-warning-text");
  });

  it("makes a cell a real button only when it has an action", () => {
    const open = vi.fn();
    render(
      <KpiRail
        label="Totals"
        items={[
          { key: "a", label: "Overdue", value: "3", onClick: open, actionLabel: "Show 3 overdue payments" },
          { key: "b", label: "Paid", value: "9" },
        ]}
      />,
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Show 3 overdue payments" }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("renders nothing for an empty list", () => {
    const { container } = render(<KpiRail label="Totals" items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("rules only the second phone row, never the first", () => {
    expect([0, 1, 2, 3].map(kpiCellNeedsTopRule)).toEqual([false, false, true, true]);
  });

  it("uses literal column classes and wraps five or six items to three columns on tablet", () => {
    expect(kpiRailColumns(4)).toBe("sm:grid-cols-4");
    expect(kpiRailColumns(6)).toBe("sm:grid-cols-3 lg:grid-cols-6");
    expect(kpiRailColumns(0)).toBe("sm:grid-cols-1");
    expect(kpiRailColumns(9)).toBe("sm:grid-cols-3 lg:grid-cols-6");
  });
});
