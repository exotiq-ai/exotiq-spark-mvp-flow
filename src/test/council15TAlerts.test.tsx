/**
 * Council round 14 → 15, area T: FleetCopilot → Insights → System alerts.
 * - opus-B R14-3: every alert drew the Messages icon and none was ever raised, because the icon and the priority
 *   switched on the bell's display tones ("warning", "error", "alert"), which no stored notification carries.
 *   They are keyed on the stored types now (src/lib/systemAlerts.ts).
 * - opus-B R14-5: the heading said "N unread" and nothing marked which rows: unread rows carry the bell's dot
 *   (with "Unread" for screen readers) and the medium weight; once read they are regular.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { systemAlertPriority, systemAlertTone } from "@/lib/systemAlerts";

const state = vi.hoisted(() => ({
  notifications: [] as Array<Record<string, unknown>>,
  updates: [] as Array<{ table: string; values: unknown; id: unknown }>,
}));

vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    const query: Record<string, unknown> = {};
    for (const step of ["select", "eq", "order"]) query[step] = () => query;
    query.limit = async () => ({ data: table === "notifications" ? state.notifications : [], error: null });
    query.update = (values: unknown) => ({
      eq: async (_col: string, id: unknown) => {
        state.updates.push({ table, values, id });
        return { error: null };
      },
    });
    return query;
  };
  return { supabase: { from } };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/useLocationFilteredFleet", () => ({
  useLocationFilteredFleet: () => ({ vehicles: [], bookings: [], payments: [], loading: false }),
}));
vi.mock("@/components/common/AskRariQuickAction", () => ({ AskRariQuickAction: () => null }));
vi.mock("@/components/rari/RariVoiceInterface", () => ({ RariVoiceInterface: () => null }));

import { CoreEnhanced } from "@/components/dashboard/CoreEnhanced";

describe("an alert's priority and icon come from its stored type (opus-B R14-3)", () => {
  it("raises overdue money and late cars, and marks what is due soon as medium", () => {
    expect(systemAlertPriority("payment_overdue")).toBe("high");
    expect(systemAlertPriority("late_return")).toBe("high");
    expect(systemAlertPriority("deposit_due")).toBe("medium");
    expect(systemAlertPriority("pending_pickup")).toBe("medium");
    expect(systemAlertPriority("maintenance_due")).toBe("medium");
    for (const type of ["booking", "booking_update", "payment", "damage", "damage_claim", "mention", "role_change", "team_member_joined"]) {
      expect(systemAlertPriority(type), type).toBe("low");
    }
  });

  it("never reads the bell's display tones, which no row is stored with", () => {
    for (const tone of ["alert", "error", "warning", "success", "info", "", null, undefined]) {
      expect(systemAlertPriority(tone)).toBe("low");
      expect(systemAlertTone(tone)).toBe("neutral");
    }
  });

  it("draws red for high, amber for medium and for damage, neutral for the rest", () => {
    expect(systemAlertTone("payment_overdue")).toBe("destructive");
    expect(systemAlertTone("late_return")).toBe("destructive");
    expect(systemAlertTone("deposit_due")).toBe("warning");
    expect(systemAlertTone("damage")).toBe("warning");
    expect(systemAlertTone("damage_claim")).toBe("warning");
    expect(systemAlertTone("booking_update")).toBe("neutral");
    expect(systemAlertTone("tenant_document_signed")).toBe("neutral");
  });
});

describe("System alerts on the page (opus-B R14-3, R14-5)", () => {
  beforeEach(() => {
    state.updates = [];
  });

  const alert = (id: string, type: string, message: string, data: Record<string, unknown> | null, read = false) => ({
    id,
    type,
    title: "Title",
    message,
    read,
    data,
    created_at: new Date().toISOString(),
  });

  const openInsights = async () => {
    render(
      <MemoryRouter initialEntries={["/dashboard/core"]}>
        <CoreEnhanced />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getAllByRole("tab").length).toBeGreaterThan(0));
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Insights/ }), { button: 0 });
    await screen.findByRole("heading", { name: "System alerts" });
  };
  const alertsList = () => screen.getByRole("heading", { name: "System alerts" }).closest("section") as HTMLElement;
  const rowOf = (text: string) => within(alertsList()).getByText(text).closest("li") as HTMLElement;
  const dotOf = (row: HTMLElement) => row.querySelector("span.rounded-full.bg-primary");

  it("never draws the Messages icon; overdue money is raised and red, a booking notice is neutral", async () => {
    state.notifications = [
      alert("n1", "payment_overdue", "A test renter owes on a booking ($5,028)", { booking_id: "b1" }),
      alert("n2", "deposit_due", "Deposit due from a test renter", { booking_id: "b2" }),
      alert("n3", "booking_update", "Booking for a test renter was updated", { booking_id: "b3" }),
      alert("n4", "damage", "Damage reported on a test car", { claim_id: "c1" }),
    ];
    await openInsights();
    const list = alertsList();
    expect(list.querySelector("svg.lucide-message-square")).toBeNull();

    const overdue = rowOf("A test renter owes on a booking ($5,028)");
    expect(within(overdue).getByText("High")).toBeInTheDocument();
    expect(overdue.querySelector("svg")?.getAttribute("class")).toContain("text-destructive-text");

    const deposit = rowOf("Deposit due from a test renter");
    expect(within(deposit).getByText("Medium")).toBeInTheDocument();
    expect(deposit.querySelector("svg")?.getAttribute("class")).toContain("text-warning-text");

    const damage = rowOf("Damage reported on a test car");
    expect(within(damage).queryByText(/^(High|Medium)$/)).toBeNull();
    expect(damage.querySelector("svg")?.getAttribute("class")).toContain("text-warning-text");

    const notice = rowOf("Booking for a test renter was updated");
    expect(within(notice).queryByText(/^(High|Medium)$/)).toBeNull();
    expect(notice.querySelector("svg.lucide-info")).not.toBeNull();
    expect(notice.querySelector("svg")?.getAttribute("class")).toContain("text-muted-foreground");
  });

  it("marks the unread rows the heading counts, and a row turns regular once it is opened", async () => {
    state.notifications = [
      alert("n1", "deposit_due", "Deposit due from a test renter", { booking_id: "b1" }),
      alert("n2", "team_member_joined", "A test person joined the team", {}),
      alert("n3", "late_return", "Late return of a test car", { booking_id: "b2" }, true),
    ];
    await openInsights();
    expect(await screen.findByText("2 unread")).toBeInTheDocument();

    const unreadTitle = within(alertsList()).getByText("Deposit due from a test renter");
    expect(unreadTitle.className).toContain("font-medium");
    expect(within(unreadTitle).getByText("Unread", { exact: false }).className).toContain("sr-only");
    expect(dotOf(rowOf("Deposit due from a test renter"))).not.toBeNull();
    // A row with nowhere to open is marked the same way.
    expect(dotOf(rowOf("A test person joined the team"))).not.toBeNull();

    const readTitle = within(alertsList()).getByText("Late return of a test car");
    expect(readTitle.className).not.toContain("font-medium");
    expect(within(readTitle).queryByText("Unread", { exact: false })).toBeNull();
    expect(dotOf(rowOf("Late return of a test car"))).toBeNull();

    // The accessible name of a row button says it is unread.
    expect(screen.getByRole("button", { name: /^Unread: Deposit due from a test renter/ })).toBeInTheDocument();
  });

  it("drops the marker as soon as the operator opens the alert", async () => {
    state.notifications = [alert("n1", "deposit_due", "Deposit due from a test renter", { booking_id: "b1" })];
    await openInsights();
    expect(screen.getByText("1 unread")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Deposit due from a test renter/ }));
    expect(state.updates).toEqual([{ table: "notifications", values: { read: true }, id: "n1" }]);
    await waitFor(() => expect(dotOf(rowOf("Deposit due from a test renter"))).toBeNull());
    expect(within(alertsList()).getByText("Deposit due from a test renter").className).not.toContain("font-medium");
    expect(screen.queryByText("1 unread")).toBeNull();
  });
});
