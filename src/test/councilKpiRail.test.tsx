import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  KpiRail,
  kpiCellLayout,
  kpiCellNeedsTopRule,
  kpiCellSpansPhoneRow,
  kpiRailColumns,
} from "@/components/common/KpiRail";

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

  it("is a valid description list: the term comes first, and the hint is a description too", () => {
    render(
      <KpiRail
        label="Payment totals"
        items={[{ key: "outstanding", label: "Outstanding", value: "$4,250", hint: "12 bookings" }]}
      />,
    );

    const group = screen.getByTestId("kpi-outstanding");
    // dl > div > (dt, dd, dd): nothing else may sit in the group.
    expect(Array.from(group.children).map((el) => el.tagName)).toEqual(["DT", "DD", "DD"]);
    expect(group.parentElement?.tagName).toBe("DL");
    // The figure is still drawn above its label, by order and not by source position.
    expect(screen.getByText("$4,250").className).toContain("order-1");
    expect(screen.getByText("Outstanding").className).toContain("order-2");
    expect(screen.getByText("12 bookings").tagName).toBe("DD");
    expect(screen.getByText("12 bookings").className).toContain("order-3");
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

  it("makes a cell a real button only when it has an action, and the button lives inside the dd", () => {
    const open = vi.fn();
    render(
      <KpiRail
        label="Totals"
        items={[
          { key: "a", label: "Overdue", value: "3", onClick: open, actionLabel: "Show overdue payments" },
          { key: "b", label: "Paid", value: "9" },
        ]}
      />,
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0].parentElement?.tagName).toBe("DD");
    fireEvent.click(buttons[0]);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("keeps the figure in a clickable cell's accessible name", () => {
    render(
      <KpiRail
        label="Totals"
        items={[
          { key: "a", label: "Overdue", value: "3", onClick: () => {}, actionLabel: "Show overdue payments" },
          { key: "b", label: "Next pickup", value: "2:30 PM", onClick: () => {} },
        ]}
      />,
    );

    expect(screen.getByRole("button", { name: "Overdue 3 Show overdue payments" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next pickup 2:30 PM" })).toBeInTheDocument();
  });

  it("renders nothing for an empty list", () => {
    const { container } = render(<KpiRail label="Totals" items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps a gap between the two phone columns so a label never runs into its neighbour", () => {
    render(<KpiRail label="Totals" items={[{ key: "a", label: "A", value: "1" }, { key: "b", label: "B", value: "2" }]} />);
    const classes = screen.getByLabelText("Totals").className.split(/\s+/);
    expect(classes).toContain("gap-x-4");
    expect(classes).toContain("sm:gap-x-0");
  });

  it("rules only the second phone row, never the first", () => {
    expect([0, 1, 2, 3].map(kpiCellNeedsTopRule)).toEqual([false, false, true, true]);
  });

  it("lets a last odd cell span both phone columns, so no rule stops halfway", () => {
    expect([0, 1, 2].map((i) => kpiCellSpansPhoneRow(i, 3))).toEqual([false, false, true]);
    expect([0, 1, 2, 3].map((i) => kpiCellSpansPhoneRow(i, 4))).toEqual([false, false, false, false]);
    expect(kpiCellSpansPhoneRow(4, 5)).toBe(true);
    expect(kpiCellSpansPhoneRow(0, 1)).toBe(true);

    const last = kpiCellLayout(2, 3).split(/\s+/);
    expect(last).toContain("col-span-2");
    expect(last).toContain("sm:col-span-1");
    expect(kpiCellLayout(1, 3).split(/\s+/)).not.toContain("col-span-2");
  });

  it("uses literal column classes: four figures are two columns on a tablet and four from lg", () => {
    expect(kpiRailColumns(3)).toBe("sm:grid-cols-3");
    expect(kpiRailColumns(4)).toBe("sm:grid-cols-2 lg:grid-cols-4");
    expect(kpiRailColumns(6)).toBe("sm:grid-cols-3 lg:grid-cols-6");
    expect(kpiRailColumns(0)).toBe("sm:grid-cols-1");
    expect(kpiRailColumns(9)).toBe("sm:grid-cols-3 lg:grid-cols-6");
  });

  it("draws the tablet rules by column: no left rule on the first cell of a second row", () => {
    // Four figures between sm and lg: 2 x 2.
    const third = kpiCellLayout(2, 4).split(/\s+/);
    expect(third).not.toContain("sm:border-l");
    expect(third).toContain("sm:border-t");
    expect(third).toContain("lg:border-l");
    expect(third).toContain("lg:border-t-0");

    const second = kpiCellLayout(1, 4).split(/\s+/);
    expect(second).toContain("sm:border-l");
    expect(second).not.toContain("sm:border-t");

    // Three figures stay one row from sm.
    expect(kpiCellLayout(2, 3).split(/\s+/)).toContain("sm:border-l");
    expect(kpiCellLayout(2, 3).split(/\s+/)).not.toContain("sm:border-t");

    // Five figures on a tablet: 3 + 2, and the last one fills the row so the rule runs full width.
    const fifth = kpiCellLayout(4, 5).split(/\s+/);
    expect(fifth).toContain("sm:col-span-2");
    expect(fifth).toContain("lg:col-span-1");
  });

  it("steps the figure size down below lg so seven-digit money fits a tablet column", () => {
    render(<KpiRail label="Totals" items={[{ key: "a", label: "Collected", value: "$1,322,408" }]} />);
    const figure = screen.getByText("$1,322,408").className.split(/\s+/);
    expect(figure).toContain("text-2xl");
    expect(figure).toContain("lg:text-[1.75rem]");
    expect(figure.some((c) => c.startsWith("sm:text-"))).toBe(false);
  });
});

describe("KpiRail clickable names", () => {
  it("uses an action label alone when it already states the figure", () => {
    render(
      <KpiRail
        label="Totals"
        items={[{ key: "a", label: "Overdue", value: "3", onClick: () => {}, actionLabel: "Show 3 overdue payments" }]}
      />,
    );
    expect(screen.getByRole("button", { name: "Show 3 overdue payments" })).toBeInTheDocument();
  });
});
