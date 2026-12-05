/**
 * Council round 12 → 13, area X: the bell's panel.
 * - opus-A R12-1 (P2): "View details" shows only when the stored notification has somewhere to land, and the
 *   fleet alerts land there (Bookings → Payments with the booking, the booking, Fleet → Maintenance).
 * - fable-A R12-1: the pricing insight no longer prints a weekly figure made of a constant.
 * - sonnet-A R12-2: a swipe on a phone marks a stored notification read; deleting stays on the named X button.
 */
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

const state = vi.hoisted(() => ({
  markAsRead: vi.fn(),
  markAllAsRead: vi.fn(),
  deleteNotification: vi.fn(),
  clearAll: vi.fn(),
  notifications: [] as Array<Record<string, unknown>>,
  vehicles: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/hooks/useMoney", () => ({
  useMoney: () => ({ money: (v: number) => `$${v.toLocaleString("en-US")}` }),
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
    markAsRead: state.markAsRead,
    markAllAsRead: state.markAllAsRead,
    deleteNotification: state.deleteNotification,
    clearAll: state.clearAll,
  }),
}));

import { UnifiedNotificationCenter } from "@/components/common/UnifiedNotificationCenter";

const alert = (id: string, type: string, title: string, data: Record<string, unknown> | null) => ({
  id,
  type,
  title,
  message: "Test message",
  read: false,
  data,
  created_at: "2026-11-30T10:00:00Z",
  timestamp: "2 days ago",
});

let search = "";
const Probe = () => {
  search = useLocation().search;
  return null;
};

const openPanel = () => {
  render(
    <MemoryRouter>
      <UnifiedNotificationCenter />
      <Probe />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
};
const rowOf = (title: string) => screen.getAllByText(title)[0].closest("[class*='p-4']") as HTMLElement;

beforeEach(() => {
  for (const f of [state.markAsRead, state.markAllAsRead, state.deleteNotification, state.clearAll]) {
    f.mockReset();
    f.mockResolvedValue(true);
  }
  state.notifications = [];
  state.vehicles = [];
  search = "";
});

describe('"View details" on stored notifications (opus-A R12-1)', () => {
  // Round 14 (opus-A R13-3): in the keys Bookings reads for its Payments tab, not `view` / `bookingId` (which
  // opened the booking's card on Overview); and opening it marks it read.
  it("a payment overdue alert opens Bookings → Payments with the booking, and counts as read", () => {
    state.notifications = [alert("n1", "payment_overdue", "Payment Overdue", { ref: "payment_overdue_b1", booking_id: "b1" })];
    openPanel();
    fireEvent.click(within(rowOf("Payment Overdue")).getByRole("button", { name: "View details" }));
    const p = new URLSearchParams(search);
    expect(p.get("module")).toBe("book");
    expect(p.get("tab")).toBe("payments");
    expect(p.get("paymentBookingId")).toBe("b1");
    expect(p.get("view")).toBeNull();
    expect(p.get("bookingId")).toBeNull();
    expect(state.markAsRead).toHaveBeenCalledWith("n1");
  });

  it("a late return opens the booking; maintenance due opens Fleet → Maintenance", () => {
    state.notifications = [
      alert("n1", "late_return", "Late Return", { ref: "late_return_b2", booking_id: "b2" }),
      alert("n2", "maintenance_due", "Maintenance Due", { ref: "maintenance_due_m1", maintenance_id: "m1", vehicle_id: "v1" }),
    ];
    openPanel();
    fireEvent.click(within(rowOf("Late Return")).getByRole("button", { name: "View details" }));
    let p = new URLSearchParams(search);
    expect(p.get("module")).toBe("book");
    expect(p.get("bookingId")).toBe("b2");
    expect(p.get("view")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    fireEvent.click(within(rowOf("Maintenance Due")).getByRole("button", { name: "View details" }));
    p = new URLSearchParams(search);
    expect(p.get("module")).toBe("fleet");
    expect(p.get("tab")).toBe("maintenance");
  });

  it("a notification with nowhere to land has no View details", () => {
    state.notifications = [
      alert("n1", "team_member_joined", "New Team Member Joined", { new_user_name: "Test Person" }),
      alert("n2", "mention", "You were mentioned", { conversation_id: "c1" }),
    ];
    openPanel();
    expect(within(rowOf("New Team Member Joined")).queryByRole("button", { name: "View details" })).toBeNull();
    expect(within(rowOf("You were mentioned")).queryByRole("button", { name: "View details" })).toBeNull();
  });
});

describe("the pricing insight states no made-up figure (fable-A R12-1)", () => {
  it("says how many premium cars, and no weekly amount", () => {
    state.vehicles = Array.from({ length: 7 }, (_, i) => ({ id: `v${i}`, status: "rented", current_rate: 1500 }));
    openPanel();
    expect(screen.getByText("7 premium vehicles could benefit from AI pricing optimization")).toBeTruthy();
    expect(screen.queryByText(/\/week/)).toBeNull();
  });
});

describe("a swipe never deletes a stored notification (sonnet-A R12-2)", () => {
  const src = readFileSync(resolve(__dirname, "..", "components/common/UnifiedNotificationCenter.tsx"), "utf8");
  const swipe = src.slice(src.indexOf("const handleSwipeDismiss"), src.indexOf("const renderNotificationContent"));

  it("the swipe marks a stored row read and only hides an insight", () => {
    expect(swipe).toContain("markAsRead(notification)");
    expect(swipe).not.toContain("deleteNotification(notification)");
    expect(swipe).toMatch(/isAIAlert\(notification\)[\s\S]*setDismissedAlerts/);
  });

  it("the X button still deletes, by name", async () => {
    state.notifications = [alert("n1", "payment_overdue", "Payment Overdue", { booking_id: "b1" })];
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Delete notification: Payment Overdue" }));
    await act(async () => { await Promise.resolve(); });
    expect(state.deleteNotification).toHaveBeenCalledWith("n1");
  });
});
