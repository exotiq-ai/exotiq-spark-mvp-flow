/**
 * Council round 11, area A (sonnet R10-3): at 768-820 px of window height the sidebar's nav cut its last group
 * ("Management", which holds Settings) with no sign that it scrolls. The nav now shows the same 20 px end fade
 * as the scrolling tab row, only while there is more below. No layout change: the nav still takes the space
 * between the logo and the footer and scrolls on its own.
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
  Object.defineProperty(el, "scrollTop", { configurable: true, value: top });
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: height });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: client });
  fireEvent.scroll(el);
};

describe.each([
  ["the open sidebar", false],
  ["the tablet rail", true],
])("%s: the nav says when there is more below (sonnet R10-3)", (_, tablet) => {
  it("shows the end fade only while the nav has more below", () => {
    screenSize.isTablet = tablet;
    render(<DashboardSidebarEnhanced activeModule="dashboard" onModuleChange={() => {}} isSuperAdmin />);
    const nav = screen.getByRole("navigation", { name: "Main" });

    // Everything fits: no cue.
    expect(screen.queryByTestId("sidebar-nav-fade-end")).toBeNull();

    // A short window: the last group is below the fold.
    setScroll(nav, { top: 0, height: 900, client: 520 });
    const fade = screen.getByTestId("sidebar-nav-fade-end");
    for (const k of ["pointer-events-none", "absolute", "inset-x-0", "bottom-0", "h-5", "bg-gradient-to-t", "from-background", "to-transparent"]) {
      expect(fade.className.split(/\s+/)).toContain(k);
    }
    expect(fade.getAttribute("aria-hidden")).toBe("true");

    // Scrolled to the end: the cue goes.
    setScroll(nav, { top: 380, height: 900, client: 520 });
    expect(screen.queryByTestId("sidebar-nav-fade-end")).toBeNull();
  });

  it("keeps the layout: the nav fills the column between the logo and the footer and scrolls itself", () => {
    screenSize.isTablet = tablet;
    render(<DashboardSidebarEnhanced activeModule="dashboard" onModuleChange={() => {}} isSuperAdmin />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    const nc = nav.className.split(/\s+/);
    for (const k of ["flex-1", "overflow-y-auto", "p-3", "space-y-2"]) expect(nc).toContain(k);
    const wrap = nav.parentElement!.className.split(/\s+/);
    for (const k of ["relative", "flex", "min-h-0", "flex-1", "flex-col"]) expect(wrap).toContain(k);
    expect(nav.parentElement!.tagName).toBe("DIV");
    expect(nav.parentElement!.parentElement!.tagName).toBe("ASIDE");
  });
});
