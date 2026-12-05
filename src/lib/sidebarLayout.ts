import { resolveSidebarCollapsed } from "@/lib/sidebarCollapse";

/**
 * How the dashboard sidebar is laid out at each width.
 *
 * - Desktop (from 1024 px): it sits in the page flow, 240 px wide or collapsed to a 72 px icon rail.
 *   The user's saved choice decides; with none, it starts expanded.
 * - Tablet (768–1023 px): the place it takes in the flow is always the 72 px rail. Opening it there
 *   lays the full sidebar OVER the page with a scrim behind it; it never pushes the page, which left
 *   490 px for content and ran the header's location picker under its buttons. Being open on a
 *   tablet is a passing state, not a saved choice, so a page never loads with the overlay up.
 */
export interface SidebarLayoutInput {
  /** The saved desktop choice: true = collapsed, false = expanded, null/undefined = never chosen. */
  saved: boolean | null | undefined;
  isTablet: boolean;
  /** Whether the user has the sidebar open right now on a tablet. Ignored on desktop. */
  tabletOpen: boolean;
}

export interface SidebarLayout {
  /** Icons only (no labels, no group headings). */
  collapsed: boolean;
  /** Drawn over the page with a scrim, out of the flow. Tablet only. */
  overlay: boolean;
  /** The width the sidebar occupies in the page flow, in px. */
  flowWidth: 72 | 240;
}

export function sidebarLayout({ saved, isTablet, tabletOpen }: SidebarLayoutInput): SidebarLayout {
  if (isTablet) {
    return { collapsed: !tabletOpen, overlay: tabletOpen, flowWidth: 72 };
  }
  const collapsed = resolveSidebarCollapsed(saved, false);
  return { collapsed, overlay: false, flowWidth: collapsed ? 72 : 240 };
}
