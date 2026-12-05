import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Calendar } from "lucide-react";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/common/EmptyState";
import { VehicleThumbnail } from "@/components/common/VehicleThumbnail";

// Council round 3, shared primitives: a quiet secondary badge, a square checkbox, a flat empty state and a
// vehicle thumbnail that is either a named control or a plain picture.

vi.mock("@/contexts/TeamContext", () => ({ useTeam: () => ({ currentTeam: { id: "t1", is_demo_account: false } }) }));

describe("Badge", () => {
  it("secondary is a muted surface with the page's text colour, not a filled slab", () => {
    const classes = badgeVariants({ variant: "secondary" }).split(/\s+/);
    expect(classes).toContain("bg-muted");
    expect(classes).toContain("text-foreground");
    expect(classes.some((c) => c.includes("bg-secondary"))).toBe(false);
  });

  it("neutral text is darker than muted-foreground on the muted pill", () => {
    const classes = badgeVariants({ variant: "neutral" }).split(/\s+/);
    expect(classes).toContain("bg-muted");
    expect(classes).toContain("text-foreground/70");
    expect(classes).not.toContain("text-muted-foreground");
  });

  it("still renders its children", () => {
    render(<Badge variant="secondary">Normal</Badge>);
    expect(screen.getByText("Normal")).toBeInTheDocument();
  });
});

describe("Checkbox", () => {
  it("has 4 px corners so it does not read as a radio button", () => {
    render(<Checkbox aria-label="Select row" />);
    const classes = screen.getByRole("checkbox", { name: "Select row" }).className.split(/\s+/);
    expect(classes).toContain("rounded-[4px]");
    expect(classes).not.toContain("rounded-sm");
    expect(classes).not.toContain("rounded-full");
  });
});

describe("EmptyState", () => {
  it("is a flat block: no card of its own, no icon disc, title at body size", () => {
    const { container } = render(
      <EmptyState icon={Calendar} title="No bookings today" description="No pickups and no cars out." />,
    );
    const title = screen.getByRole("heading", { name: "No bookings today" });
    expect(title.className.split(/\s+/)).toContain("text-base");
    expect(title.className).not.toMatch(/text-(xl|2xl)/);
    expect(container.innerHTML).not.toContain("border-dashed");
    expect(container.innerHTML).not.toContain("rounded-full");
    expect(container.innerHTML).not.toMatch(/w-20|h-20|w-16 /);
    // The icon is drawn (a lucide icon is an object, not a function) and is decorative.
    const icon = container.querySelector("svg");
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
  });

  it("the card variant draws no card either", () => {
    const { container } = render(
      <EmptyState variant="card" icon={Calendar} title="Nothing" description="Nothing yet." />,
    );
    expect(container.querySelector(".border-dashed")).toBeNull();
    expect(container.firstElementChild?.className).not.toMatch(/\bborder\b/);
  });

  it("keeps its actions", () => {
    const add = vi.fn();
    render(
      <EmptyState
        icon={Calendar}
        title="No bookings"
        description="Create one to get started."
        action={{ label: "Create booking", onClick: add }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Create booking" }));
    expect(add).toHaveBeenCalledTimes(1);
  });
});

describe("VehicleThumbnail", () => {
  it("is a named control that answers Enter and Space when it opens something, photo or not", () => {
    const open = vi.fn();
    render(<VehicleThumbnail vehicleName="Coupe 12" onClick={open} />);
    const control = screen.getByRole("button", { name: "Open Coupe 12" });
    expect(control.getAttribute("tabindex")).toBe("0");

    fireEvent.keyDown(control, { key: "Enter" });
    fireEvent.keyDown(control, { key: " " });
    fireEvent.click(control);
    expect(open).toHaveBeenCalledTimes(3);

    fireEvent.keyDown(control, { key: "a" });
    expect(open).toHaveBeenCalledTimes(3);
  });

  it("takes a caller's own name", () => {
    render(<VehicleThumbnail vehicleName="Coupe 12" onClick={() => {}} actionLabel="View Coupe 12 photos" />);
    expect(screen.getByRole("button", { name: "View Coupe 12 photos" })).toBeInTheDocument();
  });

  it("is a plain picture with no role and no tab stop when it opens nothing", () => {
    const { container } = render(<VehicleThumbnail vehicleName="Coupe 12" imageUrl="https://example.test/c.jpg" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelector("[tabindex]")).toBeNull();
    expect(screen.getByAltText("Coupe 12")).toBeInTheDocument();
  });

  it("does not clip its badge: the badge sits outside the layer that clips the image", () => {
    const { container } = render(
      <VehicleThumbnail vehicleName="Coupe 12" badge={<span data-testid="count">1</span>} />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.className.split(/\s+/)).not.toContain("overflow-hidden");
    const badge = screen.getByTestId("count");
    expect(badge.closest(".overflow-hidden")).toBeNull();
    expect(root.querySelector(".overflow-hidden")).not.toBeNull();
  });
});
