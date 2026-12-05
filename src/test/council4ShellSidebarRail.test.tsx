import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DashboardSidebarEnhanced } from "@/components/dashboard/DashboardSidebarEnhanced";
import { focusTrapTarget } from "@/lib/focusTrap";

// Council round 4: in the 72 px tablet rail the Team and Management icons were drawn over each other.
// A group's items sat in a box that animated its height; when that box was left a few px tall, its
// 40 px links painted over the next group. In the rail every group is now a plain block, drawn whole,
// with no height or opacity animation, before and after the tablet overlay opens and closes.

const screenSize = vi.hoisted(() => ({ isTablet: true }));

vi.mock("@/hooks/use-mobile", () => ({ useIsTablet: () => screenSize.isTablet }));
vi.mock("@/hooks/useUserRole", () => ({
  useUserRole: () => ({ role: "owner", loading: false, isReadOnly: false, hasRoleOrHigher: () => true }),
}));
vi.mock("@/hooks/useProfile", () => ({ useProfile: () => ({ profile: null, displayName: "Test Operator" }) }));
vi.mock("@/hooks/useRariInsightsCount", () => ({
  useRariInsightsCount: () => ({ count: 0, urgentCount: 0, highCount: 0, isLoading: false }),
}));

const GROUPS = ["operations", "intelligence", "team", "management"];

const renderSidebar = () =>
  render(<DashboardSidebarEnhanced activeModule="dashboard" onModuleChange={() => {}} isSuperAdmin />);

const expectRailDrawnWhole = () => {
  for (const id of GROUPS) {
    const group = screen.getByTestId(`sidebar-group-${id}`);
    // No animated height or opacity left on the box: it is as tall as its links.
    expect(group.style.height).toBe("");
    expect(group.style.opacity).toBe("");
    expect(group.className).not.toMatch(/overflow-hidden/);
  }
  for (const id of ["team-hub", "messages", "settings", "super-admin"]) {
    expect(screen.getByTestId(`sidebar-nav-${id}`)).toBeInTheDocument();
  }
};

describe("tablet rail (council round 4)", () => {
  beforeEach(() => {
    screenSize.isTablet = true;
    window.localStorage.clear();
    document.body.style.overflow = "";
  });

  it("draws every group whole, even the groups saved as closed in the full sidebar", () => {
    window.localStorage.setItem("sidebarExpandedGroups", JSON.stringify(["operations"]));
    renderSidebar();
    expectRailDrawnWhole();
  });

  it("is still drawn whole after the overlay has been opened and closed", async () => {
    renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(screen.getByRole("dialog", { name: "Main menu" })).toBeInTheDocument();
    await act(async () => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expectRailDrawnWhole();
  });

  it("open overlay: 40 px group headings, page scroll locked, and unlocked on close", async () => {
    renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
    const heading = screen.getByRole("button", { name: "Team" });
    expect(heading.className).toMatch(/\bmin-h-10\b/);
    expect(heading.className).toMatch(/\blg:min-h-0\b/);
    expect(document.body.style.overflow).toBe("hidden");
    await act(async () => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    expect(document.body.style.overflow).toBe("");
  });

  it("names Ask Rari in sentence case", () => {
    renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(screen.getByText("Voice assistant")).toBeInTheDocument();
    expect(screen.queryByText("Voice AI Assistant")).not.toBeInTheDocument();
  });
});

describe("focusTrapTarget (Tab stays inside the overlay)", () => {
  it("wraps from the last to the first and back", () => {
    expect(focusTrapTarget(5, 4, false)).toBe(0);
    expect(focusTrapTarget(5, 0, true)).toBe(4);
  });
  it("lets the browser step inside the panel", () => {
    expect(focusTrapTarget(5, 2, false)).toBeNull();
    expect(focusTrapTarget(5, 2, true)).toBeNull();
  });
  it("pulls focus that is outside the panel back in", () => {
    expect(focusTrapTarget(5, -1, false)).toBe(0);
    expect(focusTrapTarget(5, -1, true)).toBe(4);
  });
  it("does nothing for an empty panel", () => {
    expect(focusTrapTarget(0, -1, false)).toBeNull();
  });
});
