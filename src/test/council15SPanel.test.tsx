/**
 * Council round 15, implementer S (fable-A, taste): in the bell's panel, "View details" on an AI insight opened its
 * page and left the insight unread, while a stored notification's "View details" marks it read. Opening either one
 * now counts as reading it.
 */
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const state = vi.hoisted(() => ({
  markAsRead: vi.fn(),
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
    markAllAsRead: vi.fn(async () => true),
    deleteNotification: vi.fn(async () => true),
    clearAll: vi.fn(async () => true),
  }),
}));

import { UnifiedNotificationCenter } from "@/components/common/UnifiedNotificationCenter";

const insightTitle = "Dynamic pricing opportunity";
const bell = () => screen.getByRole("button", { name: /^Notifications/ });
const rowOf = (title: string) => screen.getAllByText(title)[0].closest("[class*='p-4']") as HTMLElement;
const flush = () => act(async () => { await Promise.resolve(); });

const openPanel = (onNavigate = vi.fn()) => {
  render(
    <MemoryRouter>
      <UnifiedNotificationCenter onNavigate={onNavigate} />
    </MemoryRouter>,
  );
  fireEvent.click(bell());
  return onNavigate;
};

beforeEach(() => {
  state.markAsRead.mockReset();
  state.markAsRead.mockResolvedValue(true);
  state.notifications = [];
  // One insight: seven cars above $1,000 a day, none available.
  state.vehicles = Array.from({ length: 7 }, (_, i) => ({ id: `v${i}`, status: "rented", current_rate: 1500 }));
});

describe('"View details" on an AI insight marks it read, as on a stored notification (fable-A)', () => {
  it("opens the insight's page and the bell no longer counts it", async () => {
    const onNavigate = openPanel();
    expect(bell().getAttribute("aria-label")).toBe("Notifications, 1 unread");
    fireEvent.click(within(rowOf(insightTitle)).getByRole("button", { name: "View details" }));
    await flush();
    expect(onNavigate).toHaveBeenCalledWith("motoriq");
    expect(bell().getAttribute("aria-label")).toBe("Notifications");
    // Local only: an insight is never written to the database.
    expect(state.markAsRead).not.toHaveBeenCalled();

    // Open again: the insight is there, read.
    fireEvent.click(bell());
    expect(rowOf(insightTitle).className).not.toContain("bg-primary/5");
    expect(screen.queryByRole("button", { name: `Mark as read: ${insightTitle}` })).toBeNull();
  });

  it("a stored notification's View details still marks it read", async () => {
    state.vehicles = [];
    state.notifications = [
      {
        id: "n1",
        type: "payment",
        title: "Payment overdue",
        message: "A booking has an amount due",
        read: false,
        data: { booking_id: "b1" },
        created_at: "2026-11-30T10:00:00Z",
        timestamp: "2 days ago",
      },
    ];
    openPanel();
    fireEvent.click(within(rowOf("Payment overdue")).getByRole("button", { name: "View details" }));
    await flush();
    expect(state.markAsRead).toHaveBeenCalledWith("n1");
  });
});
