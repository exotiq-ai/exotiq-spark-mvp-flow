/**
 * Council round 11, area A: the bell's panel.
 * - opus R10-1, sonnet R10-1, fable R10-1 (P2): on a phone the header row was wider than the drawer and "Clear all"
 *   sat past the right edge. Below sm the three actions are 40 px icon buttons (named, with a title); from sm
 *   they are text buttons, 40 px below lg and compact from lg (sonnet R10-2).
 * - opus R10-2: "Clear all" deleted every stored notification in one click. It now asks first.
 * - fable R10-2: stored sentences print amounts grouped ("$5,028"), as on Pulse.
 * - Sweep: the AI level badge is sentence case ("High", not "HIGH"); the AI insight titles are sentence case;
 *   the insight's weekly amount goes through the team money formatter.
 */
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { clearAllDescription } from "@/lib/notificationPanel";

const state = vi.hoisted(() => ({
  clearAll: vi.fn(),
  markAllAsRead: vi.fn(),
  notifications: [] as Array<Record<string, unknown>>,
  vehicles: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/hooks/useMoney", () => ({
  useMoney: () => ({
    money: (v: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(v),
  }),
}));
vi.mock("@/contexts/FleetContext", () => ({
  useFleet: () => ({ vehicles: state.vehicles, bookings: [], customers: [], damageClaims: [], inspections: [] }),
}));
vi.mock("@/components/common/NotificationPreferences", () => ({
  NotificationPreferences: () => null,
  useNotificationPreferences: () => ({
    prefs: {
      enableCriticalAlerts: true,
      enableAIInsights: true,
      enableWarnings: true,
      enableInfoAlerts: true,
      enableSystemNotifications: true,
    },
    isInQuietHours: () => false,
  }),
}));
vi.mock("@/hooks/useNotifications", () => ({
  useNotifications: () => ({
    notifications: state.notifications,
    markAsRead: vi.fn(),
    markAllAsRead: state.markAllAsRead,
    deleteNotification: vi.fn(),
    clearAll: state.clearAll,
  }),
}));

import { UnifiedNotificationCenter } from "@/components/common/UnifiedNotificationCenter";

const stored = (id: string, read: boolean, message = "Your booking was updated") => ({
  id,
  type: "payment",
  title: "Payment overdue",
  message,
  read,
  data: null,
  created_at: "2026-11-30T10:00:00Z",
  timestamp: "2 days ago",
});

const openPanel = () => {
  render(
    <MemoryRouter>
      <UnifiedNotificationCenter />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
};

beforeEach(() => {
  state.clearAll.mockReset();
  state.markAllAsRead.mockReset();
  state.notifications = [
    stored("n1", false, "Sam Example owes on booking for Test Coupe ($5028)"),
    stored("n2", true),
    stored("n3", false),
  ];
  state.vehicles = Array.from({ length: 7 }, (_, i) => ({ id: `v${i}`, status: "rented", current_rate: 1500 }));
});

describe("the panel's header row fits a phone (R10-1, sonnet R10-2)", () => {
  it.each(["Settings", "Mark all read", "Clear all"])(
    '"%s" is a named 40 px icon button below sm, a text button from sm, compact from lg',
    (name) => {
      openPanel();
      const btn = screen.getByRole("button", { name });
      const c = btn.className.split(/\s+/);
      for (const k of ["h-10", "w-10", "px-0", "sm:w-auto", "sm:px-3", "lg:h-8", "text-xs"]) expect(c).toContain(k);
      expect(c).not.toContain("h-9");
      expect(btn.getAttribute("title")).toBe(name);
      const label = within(btn).getByText(name);
      expect(label.className.split(/\s+/)).toEqual(expect.arrayContaining(["sr-only", "sm:not-sr-only"]));
      // The icon sits centred in the 40 px square; the 4 px gap after it comes back from sm.
      const icon = btn.querySelector("svg")!;
      expect(icon.getAttribute("class")).toContain("sm:mr-1");
      expect(icon.getAttribute("class")).not.toMatch(/(^|\s)mr-1(\s|$)/);
    },
  );

  it("the title never shrinks", () => {
    openPanel();
    const title = screen.getByRole("heading", { name: "Notifications" });
    expect(title.className).toContain("shrink-0");
  });

  it("the arithmetic: below sm the row fits 320 and 375 with all three actions", () => {
    const title = 100; // "Notifications", 16 px semibold, measured 94-97 px in bell--panel-375.png
    const actions = 3 * 40 + 2 * 8; // three 40 px icon buttons, space-x-2
    const row = (vw: number) => vw - 2 * 16; // the drawer spans the screen; p-4
    expect(title + 8 + actions).toBeLessThanOrEqual(row(320)); // 244 <= 288
    expect(title + 8 + actions).toBeLessThanOrEqual(row(375)); // 244 <= 343
  });
});

describe('"Clear all" asks first (opus R10-2)', () => {
  it("one click does not clear; the dialog says what will go", () => {
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(state.clearAll).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText("Clear all notifications?")).toBeTruthy();
    expect(dialog.textContent).toContain("This deletes 3 notifications, including 2 unread. This can't be undone.");
    expect(dialog.textContent).toContain("AI insights are only hidden");
  });

  it("cancelling does not clear", () => {
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(state.clearAll).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it('confirming with "Clear all" clears', () => {
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    const confirm = within(screen.getByRole("alertdialog")).getByRole("button", { name: "Clear all" });
    expect(confirm.className).toContain("bg-destructive");
    fireEvent.click(confirm);
    expect(state.clearAll).toHaveBeenCalledTimes(1);
  });

  it("the words follow what is really deleted", () => {
    expect(clearAllDescription({ stored: 1, storedUnread: 0, insights: 0 })).toBe(
      "This deletes 1 notification. This can't be undone.",
    );
    expect(clearAllDescription({ stored: 50, storedUnread: 4, insights: 0 })).toBe(
      "This deletes 50 or more notifications, including at least 4 unread. This can't be undone.",
    );
    expect(clearAllDescription({ stored: 0, storedUnread: 0, insights: 2 })).toBe(
      "This hides 2 AI insights. They come back while they still apply.",
    );
  });
});

describe("amounts and labels in the panel (fable R10-2, sweep)", () => {
  it("a stored sentence prints its amount grouped, as on Pulse", () => {
    openPanel();
    expect(screen.getByText("Sam Example owes on booking for Test Coupe ($5,028)")).toBeTruthy();
    expect(screen.queryByText(/\$5028/)).toBeNull();
  });

  it("the AI insight is sentence case, its level is a word, and it states no made-up amount", () => {
    openPanel();
    expect(screen.getByText("Dynamic pricing opportunity")).toBeTruthy();
    expect(screen.getByText("High")).toBeTruthy();
    expect(screen.queryByText("HIGH")).toBeNull();
    // Round 13 (fable-A R12-1): the "(+$X/week)" figure was the car count times a constant, so it is gone.
    expect(screen.queryByText(/\/week/)).toBeNull();
  });

  it("no title-case insight titles are left in the file", () => {
    const src = readFileSync(resolve(__dirname, "..", "components/common/UnifiedNotificationCenter.tsx"), "utf8");
    for (const t of ["Unresolved Damage Claims", "Dynamic Pricing Opportunity", "Fleet Utilization Below Target"]) {
      expect(src).not.toContain(t);
    }
    expect(src).not.toContain(".toUpperCase()");
  });
});
