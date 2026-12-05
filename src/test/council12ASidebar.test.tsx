/**
 * Council round 12, area A (sonnet R11-1, fable taste): the sidebar's end fade gave no cue at 1024x768 and
 * 1280x800, because the cut fell on blank padding between groups. While the nav has more below, a small
 * "more" chevron now sits at the bottom edge of the scroll area over the fade: named for assistive tech, out
 * of the Tab order, it scrolls the nav on click and goes at the end. It is absolutely placed, so nothing moves.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DashboardSidebarEnhanced } from "@/components/dashboard/DashboardSidebarEnhanced";

const screenSize = vi.hoisted(() => ({ isTablet: false }));

vi.mock("@/hooks/use-mobile", () => ({ useIsTablet: () => screenSize.isTablet }));
vi.mock("@/hooks/useUserRole", () => ({
  useUserRole: () => ({ role: "owner", loading: false, isReadOnly: false, hasRoleOrHigher: () => true }),
}));
vi.mock("@/hooks/useProfile", () => ({ useProfile: () => ({ profile: null, displayName: "Test Operator" }) }));
vi.mock("@/hooks/useRariInsightsCount", () => ({
  useRariInsightsCount: () => ({ count: 0, urgentCount: 0, highCount: 0, isLoading: false }),
}));

const setScroll = (el: HTMLElement, { top, height, client }: { top: number; height: number; client: number }) => {
  Object.defineProperty(el, "scrollTop", { configurable: true, writable: true, value: top });
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: height });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: client });
  fireEvent.scroll(el);
};

describe.each([
  ["the open sidebar", false],
  ["the tablet rail", true],
])("%s: a visible 'more' cue at the nav's bottom edge (sonnet R11-1)", (_, tablet) => {
  it("shows a named chevron out of the Tab order only while there is more below", () => {
    screenSize.isTablet = tablet;
    render(<DashboardSidebarEnhanced activeModule="dashboard" onModuleChange={() => {}} isSuperAdmin />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(screen.queryByRole("button", { name: "Scroll the menu down" })).toBeNull();

    setScroll(nav, { top: 0, height: 900, client: 520 });
    const more = screen.getByRole("button", { name: "Scroll the menu down" });
    expect(more.getAttribute("tabindex")).toBe("-1");
    const c = more.className.split(/\s+/);
    // Placed over the nav's bottom edge, not in the flow: no layout shift.
    for (const k of ["absolute", "bottom-1", "left-1/2", "-translate-x-1/2", "bg-background"]) expect(c).toContain(k);
    expect(more.parentElement).toBe(nav.parentElement);
    // The fade stays under it.
    expect(screen.getByTestId("sidebar-nav-fade-end")).toBeTruthy();

    setScroll(nav, { top: 380, height: 900, client: 520 });
    expect(screen.queryByRole("button", { name: "Scroll the menu down" })).toBeNull();
  });

  it("scrolls the nav down on click", () => {
    screenSize.isTablet = tablet;
    render(<DashboardSidebarEnhanced activeModule="dashboard" onModuleChange={() => {}} isSuperAdmin />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    const scrollBy = vi.fn();
    Object.defineProperty(nav, "scrollBy", { configurable: true, value: scrollBy });
    setScroll(nav, { top: 0, height: 900, client: 520 });
    fireEvent.click(screen.getByRole("button", { name: "Scroll the menu down" }));
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: expect.any(Number), behavior: "smooth" }));
    expect(scrollBy.mock.calls[0][0].top).toBeGreaterThan(0);
  });
});
