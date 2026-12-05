import { describe, expect, it } from "vitest";
import { sidebarLayout } from "@/lib/sidebarLayout";

// Council round 3: below 1024 px an opened sidebar lies over the page with a scrim; it never pushes it.

describe("sidebarLayout", () => {
  it("desktop: in the flow, expanded unless the user collapsed it", () => {
    expect(sidebarLayout({ saved: null, isTablet: false, tabletOpen: false })).toEqual({
      collapsed: false,
      overlay: false,
      flowWidth: 240,
    });
    expect(sidebarLayout({ saved: true, isTablet: false, tabletOpen: false })).toEqual({
      collapsed: true,
      overlay: false,
      flowWidth: 72,
    });
  });

  it("tablet: always takes the 72 px rail in the flow, whatever was saved on a desktop", () => {
    for (const saved of [null, true, false]) {
      expect(sidebarLayout({ saved, isTablet: true, tabletOpen: false })).toEqual({
        collapsed: true,
        overlay: false,
        flowWidth: 72,
      });
    }
  });

  it("tablet, opened: the full sidebar is an overlay and the page keeps its width", () => {
    for (const saved of [null, true, false]) {
      expect(sidebarLayout({ saved, isTablet: true, tabletOpen: true })).toEqual({
        collapsed: false,
        overlay: true,
        flowWidth: 72,
      });
    }
  });

  it("desktop ignores a tablet's passing open state", () => {
    expect(sidebarLayout({ saved: true, isTablet: false, tabletOpen: true }).overlay).toBe(false);
    expect(sidebarLayout({ saved: true, isTablet: false, tabletOpen: true }).collapsed).toBe(true);
  });
});
