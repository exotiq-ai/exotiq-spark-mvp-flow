import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { KpiMoney, KpiRail, kpiMoneyShouldShorten } from "@/components/common/KpiRail";

// Council round 4: a summary figure that filters the list says so at rest and says which one is on,
// and money is shortened by the room its cell has, under one rule for every module.

describe("KpiRail filter cells", () => {
  const items = (pressed: "outstanding" | "overdue" | null) => [
    { key: "outstanding", label: "Outstanding", value: "$4,250", onClick: () => {}, pressed: pressed === "outstanding" },
    { key: "overdue", label: "Overdue", value: "$900", onClick: () => {}, pressed: pressed === "overdue" },
    { key: "open", label: "Next pickup", value: "2:30 PM", onClick: () => {} },
    { key: "plain", label: "Paid", value: "9" },
  ];

  it("marks the filter that is on with aria-pressed, and the others as off", () => {
    render(<KpiRail label="Payment totals" items={items("overdue")} />);
    expect(screen.getByRole("button", { name: /^Overdue/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^Outstanding/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("leaves aria-pressed off a cell that only opens something (backwards compatible)", () => {
    render(<KpiRail label="Payment totals" items={items(null)} />);
    expect(screen.getByRole("button", { name: /^Next pickup/ })).not.toHaveAttribute("aria-pressed");
  });

  it("gives a filter's label a resting cue, and the one that is on a Gulf Blue underline", () => {
    render(<KpiRail label="Payment totals" items={items("overdue")} />);
    const off = screen.getByText("Outstanding").className;
    const on = screen.getByText("Overdue").className;
    const plain = screen.getByText("Paid").className;
    expect(off).toContain("decoration-dotted");
    expect(on).toContain("text-primary-text");
    expect(on).toContain("decoration-primary");
    expect(on).not.toContain("decoration-dotted");
    expect(plain).not.toContain("underline");
    expect(screen.getByText("Next pickup").className).not.toContain("underline");
  });
});

describe("money by room, not by viewport", () => {
  it("shortens only when the full figure is wider than its cell", () => {
    expect(kpiMoneyShouldShorten(140, 160)).toBe(false);
    expect(kpiMoneyShouldShorten(160, 160)).toBe(false);
    expect(kpiMoneyShouldShorten(180, 160)).toBe(true);
  });

  it("never shortens on a measurement that has not happened yet", () => {
    expect(kpiMoneyShouldShorten(0, 160)).toBe(false);
    expect(kpiMoneyShouldShorten(180, 0)).toBe(false);
  });

  it("draws the full amount by default, with the full amount in the title", () => {
    render(
      <KpiRail
        label="Totals"
        items={[{ key: "due", label: "Outstanding", value: <KpiMoney amount={2314866} format={(n) => `$${n.toLocaleString("en-US")}`} formatShort={() => "$2.3M"} /> }]}
      />,
    );
    const figure = screen.getByText("$2,314,866");
    expect(figure).toHaveAttribute("title", "$2,314,866");
    expect(screen.queryByText("$2.3M")).not.toBeInTheDocument();
  });
});
