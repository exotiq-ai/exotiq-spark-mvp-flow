import { describe, expect, it, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TaskQueue } from "@/components/fleet/TaskQueue";
import { listingBannerVisible } from "@/lib/fleetListingBanner";
import type { VehicleTask } from "@/hooks/useFleetTasks";

// The owner's first look at the light theme: hairlines too faint to see on three displays, and no depth.
// Fleet: the task lists and the booking-site summary pushed the cars below the fold.

const css = readFileSync(resolve(__dirname, "../index.css"), "utf8");
const block = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  return css.slice(start, css.indexOf("\n  }", start));
};
const lightness = (scope: string, token: string) => {
  const match = block(scope).match(new RegExp(`--${token}:\\s*[\\d.]+ [\\d.]+% ([\\d.]+)%`));
  if (!match) throw new Error(`--${token} not found in ${scope}`);
  return Number(match[1]);
};

describe("light theme depth", () => {
  it("draws card edges and field outlines dark enough to see", () => {
    expect(lightness(":root", "border")).toBeLessThanOrEqual(87);
    expect(lightness(":root", "input")).toBeLessThanOrEqual(82);
  });

  it("sets white surfaces on a faintly grey page in the light theme, unchanged in the dark", () => {
    expect(lightness(":root", "background")).toBe(100);
    expect(lightness(":root", "card")).toBe(100);
    const page = lightness(":root", "page");
    expect(page).toBeLessThan(99);
    expect(page).toBeGreaterThanOrEqual(96);
    expect(lightness(".dark", "page")).toBe(lightness(".dark", "background"));
    const shell = readFileSync(resolve(__dirname, "../pages/Dashboard.tsx"), "utf8");
    expect(shell).toContain('<div className="min-h-screen bg-page mobile-friendly flex">');
  });

  // The flat variant too (council 14: it halved the edge, so most module cards had none you could see).
  it.each(["default", "flat"] as const)("gives a %s card one elevation device: the full edge, no shadow", (variant) => {
    expect(css).not.toContain("--shadow-card");
    render(<Card data-testid="card" variant={variant}>x</Card>);
    const classes = screen.getByTestId("card").className.split(/\s+/);
    expect(classes).toContain("border");
    expect(classes.some((c) => /^border-border\/\d+$/.test(c))).toBe(false);
    expect(classes.some((c) => c.startsWith("shadow"))).toBe(false);
  });

  it("keeps fields white", () => {
    render(
      <>
        <Input aria-label="field" />
        <Textarea aria-label="notes" />
      </>,
    );
    for (const el of [screen.getByLabelText("field"), screen.getByLabelText("notes")]) {
      expect(el.className.split(/\s+/)).toContain("bg-background");
    }
  });
});

const task = (id: string, priority: VehicleTask["priority"], title: string) =>
  ({
    id,
    title,
    priority,
    status: "pending",
    task_type: "wash",
    vehicle_id: "car-1",
    assigned_to: null,
    due_at: null,
  }) as unknown as VehicleTask;

const TASKS = [task("t1", "urgent", "Brake pads"), task("t2", "normal", "Wash"), task("t3", "low", "Detail")];
const noop = () => undefined;

const queue = (props: Partial<Parameters<typeof TaskQueue>[0]> = {}) =>
  render(
    <TaskQueue
      tasks={TASKS}
      vehicleMap={{ "car-1": { name: "Porsche 911" } }}
      onCompleteTask={noop}
      onClaimTask={noop}
      onViewTask={noop}
      title="Unassigned tasks"
      collapsible
      storageKey="test.tasks.open"
      {...props}
    />,
  );

describe("Fleet task lists fold away", () => {
  beforeEach(() => localStorage.clear());

  it("starts folded when asked: one line with the count and the urgent count, no rows", () => {
    queue({ defaultOpen: false });
    const toggle = screen.getByRole("button", { name: /Unassigned tasks/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("3");
    expect(toggle).toHaveTextContent("1 urgent");
    expect(screen.queryByRole("button", { name: /Open task/ })).toBeNull();
  });

  it("opens on a press and remembers the choice for the next visit", () => {
    const first = queue({ defaultOpen: false });
    fireEvent.click(screen.getByRole("button", { name: /Unassigned tasks/ }));
    expect(screen.getByRole("button", { name: /Unassigned tasks/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("button", { name: /Open task/ }).length).toBeGreaterThan(0);
    first.unmount();

    queue({ defaultOpen: false });
    expect(screen.getByRole("button", { name: /Unassigned tasks/ })).toHaveAttribute("aria-expanded", "true");
  });

  it("folds an open list and remembers that too", () => {
    const first = queue({ defaultOpen: true });
    fireEvent.click(screen.getByRole("button", { name: /Unassigned tasks/ }));
    expect(screen.queryByRole("button", { name: /Open task/ })).toBeNull();
    first.unmount();
    queue({ defaultOpen: true });
    expect(screen.getByRole("button", { name: /Unassigned tasks/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("is a plain heading when not foldable", () => {
    queue({ collapsible: false });
    expect(screen.queryByRole("button", { name: /Unassigned tasks/ })).toBeNull();
    expect(screen.getByRole("heading", { name: "Unassigned tasks" })).toBeInTheDocument();
  });
});

describe("booking-site summary can be hidden", () => {
  it("shows until hidden", () => {
    expect(listingBannerVisible(undefined, 0)).toBe(true);
    expect(listingBannerVisible(undefined, 4)).toBe(true);
  });

  it("stays hidden while nothing new is waiting to be published", () => {
    expect(listingBannerVisible(2, 2)).toBe(false);
    expect(listingBannerVisible(2, 0)).toBe(false);
  });

  it("comes back when more ready cars are waiting than when it was hidden", () => {
    expect(listingBannerVisible(2, 3)).toBe(true);
    expect(listingBannerVisible(0, 1)).toBe(true);
  });
});

