/**
 * Council round 12, area A: the bell's panel click paths.
 * - fable R11-1 (P2): dismissing an AI insight sent its word id to the database delete and raised a red error.
 *   An AI insight is local: dismissing, marking read and clearing it never call the database.
 * - fable R11-2: "Mark all read" left the insights unread (the count, the dots and the button stayed). Insights
 *   now have a per-session read state; "Mark all read" and a single "Mark as read" set it.
 * - fable R11-3 (P2): "View details" on an insight did nothing from 768 px up, because the header's bell had no
 *   navigation handler. The header now hands the page's handler to its bell.
 * - sonnet R11-2: a failed delete or clear still hid the insights. A failed database action changes nothing on
 *   screen.
 */
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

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

// The header's other pieces, so the header can be rendered with its real bell.
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@example.test" }, signOut: vi.fn() }) }));
vi.mock("@/hooks/useProfile", () => ({ useProfile: () => ({ profile: null, displayName: "Test Operator" }) }));
vi.mock("@/contexts/TeamContext", () => ({ useTeam: () => ({ currentTeam: null, refreshTeam: vi.fn() }) }));
vi.mock("@/components/common/LocationSwitcher", () => ({ LocationSwitcher: () => null }));
vi.mock("@/components/dialogs/AddLocationDialog", () => ({ AddLocationDialog: () => null }));
vi.mock("@/components/common/EnhancedGlobalSearch", () => ({ EnhancedGlobalSearch: () => null }));
vi.mock("@/components/ui/theme-toggle", () => ({ ThemeToggle: () => null }));

import { UnifiedNotificationCenter } from "@/components/common/UnifiedNotificationCenter";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";

const stored = (id: string, read: boolean) => ({
  id,
  type: "payment",
  title: "Payment overdue",
  message: "A booking has an amount due",
  read,
  data: null,
  created_at: "2026-11-30T10:00:00Z",
  timestamp: "2 days ago",
});

const bell = () => screen.getByRole("button", { name: /^Notifications/ });
const openPanel = (node: React.ReactNode = <UnifiedNotificationCenter />) => {
  render(<MemoryRouter>{node}</MemoryRouter>);
  fireEvent.click(bell());
};
const flush = () => act(async () => { await Promise.resolve(); });
const insightTitle = "Dynamic pricing opportunity";
const rowOf = (title: string) => screen.getAllByText(title)[0].closest("[class*='p-4']") as HTMLElement;

beforeEach(() => {
  for (const f of [state.markAsRead, state.markAllAsRead, state.deleteNotification, state.clearAll]) {
    f.mockReset();
    f.mockResolvedValue(true);
  }
  state.notifications = [];
  // One insight: seven cars above $1,000 a day, none available.
  state.vehicles = Array.from({ length: 7 }, (_, i) => ({ id: `v${i}`, status: "rented", current_rate: 1500 }));
});

describe("dismissing an AI insight is local (fable R11-1)", () => {
  it("an insight's X calls no database function and hides it", async () => {
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: `Delete notification: ${insightTitle}` }));
    await flush();
    expect(state.deleteNotification).not.toHaveBeenCalled();
    expect(state.clearAll).not.toHaveBeenCalled();
    expect(screen.queryByText(insightTitle)).toBeNull();
  });

  it("a stored notification's X calls the delete once, with its id", async () => {
    state.notifications = [stored("11111111-1111-4111-8111-111111111111", false)];
    state.vehicles = [];
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Delete notification: Payment overdue" }));
    await flush();
    expect(state.deleteNotification).toHaveBeenCalledTimes(1);
    expect(state.deleteNotification).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111");
  });
});

describe("insights have a read state (fable R11-2)", () => {
  it('"Mark all read" marks the insights read: the count, the dots and the button follow', async () => {
    state.notifications = [stored("n1", false)];
    openPanel();
    expect(bell().getAttribute("aria-label")).toBe("Notifications, 2 unread");
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    await flush();
    expect(state.markAllAsRead).toHaveBeenCalledTimes(1);
    expect(bell().getAttribute("aria-label")).toBe("Notifications, 1 unread"); // the stored row is the mock's
    expect(rowOf(insightTitle).className).not.toContain("bg-primary/5");
    expect(screen.queryByRole("button", { name: `Mark as read: ${insightTitle}` })).toBeNull();
  });

  it('with only insights unread, "Mark all read" clears the count and goes, without a database call', async () => {
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    await flush();
    expect(state.markAllAsRead).not.toHaveBeenCalled();
    expect(bell().getAttribute("aria-label")).toBe("Notifications");
    expect(screen.queryByRole("button", { name: "Mark all read" })).toBeNull();
  });

  it('a single "Mark as read" on an insight marks it, locally', async () => {
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: `Mark as read: ${insightTitle}` }));
    await flush();
    expect(state.markAsRead).not.toHaveBeenCalled();
    expect(bell().getAttribute("aria-label")).toBe("Notifications");
    expect(screen.queryByRole("button", { name: `Mark as read: ${insightTitle}` })).toBeNull();
  });
});

describe("a failed database action changes nothing on screen (sonnet R11-2)", () => {
  it('a failed "Clear all" keeps the insights', async () => {
    state.notifications = [stored("n1", false)];
    state.clearAll.mockResolvedValue(false);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Clear all" }));
    await flush();
    expect(state.clearAll).toHaveBeenCalledTimes(1);
    expect(screen.getByText(insightTitle)).toBeTruthy();
  });

  it('a successful "Clear all" hides the insights', async () => {
    state.notifications = [stored("n1", false)];
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Clear all" }));
    await flush();
    expect(screen.queryByText(insightTitle)).toBeNull();
  });

  it('"Clear all" with only insights hides them without a database call', async () => {
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Clear all" }));
    await flush();
    expect(state.clearAll).not.toHaveBeenCalled();
    expect(screen.queryByText(insightTitle)).toBeNull();
  });

  it('a failed "Mark all read" leaves the insights unread', async () => {
    state.notifications = [stored("n1", false)];
    state.markAllAsRead.mockResolvedValue(false);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    await flush();
    expect(bell().getAttribute("aria-label")).toBe("Notifications, 2 unread");
  });
});

describe('"View details" on an insight works from the header\'s bell (fable R11-3)', () => {
  it("navigates through the page's handler and closes the panel", async () => {
    const onNavigate = vi.fn();
    openPanel(<DashboardHeader onNavigate={onNavigate} />);
    const row = rowOf(insightTitle);
    fireEvent.click(within(row).getByRole("button", { name: "View details" }));
    await flush();
    expect(onNavigate).toHaveBeenCalledWith("motoriq");
    expect(screen.queryByText(insightTitle)).toBeNull();
  });
});
