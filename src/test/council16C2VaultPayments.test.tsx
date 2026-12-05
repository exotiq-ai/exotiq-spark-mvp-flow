/**
 * Council round 16, C2: Vault → Payments after the commit check of d54436ca.
 * - P3: "Try again" after a failed first load cleared the error and refreshed in the background, so until the
 *   retry finished the rail read "$0 · 0 open bookings" and the list "Every open booking is paid up". The
 *   section shows its loading state while the retry runs.
 * - P3: with a location chosen, Balance due and Awaiting payment follow it while the Stripe figures and the
 *   history stay team-wide; Balance due now names the location.
 * - rent-resend-payment-link accepts only a booking awaiting payment, so "Send payment link" is offered only on
 *   a marketplace booking in `pending_payment` (the condition Bookings → Payments uses).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: "u1" } } } }) },
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
  },
}));
vi.mock("@/contexts/TeamContext", () => ({ useTeam: () => ({ currentTeam: { id: "team-1" } }) }));
vi.mock("@/hooks/useMoney", () => ({
  useMoney: () => ({ money: (n: number | string | null | undefined) => `$${Number(n ?? 0).toLocaleString("en-US")}` }),
}));
vi.mock("@/hooks/useModuleNavigation", () => ({
  useModuleNavigation: () => ({ goToPayments: vi.fn(), goToBookingDetails: vi.fn() }),
}));
vi.mock("@/components/dialogs/PaymentExportDialog", () => ({ PaymentExportDialog: () => null }));
const fleet = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@/hooks/useLocationFilteredFleet", () => ({ useLocationFilteredFleet: () => fleet.current }));

import { PaymentsSection } from "@/components/dashboard/PaymentsSection";

const booking = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  status: "confirmed",
  start_date: "2026-12-10T10:00:00Z",
  end_date: "2026-12-12T10:00:00Z",
  total_value: 1000,
  booking_source: "direct",
  payment_due_at: null,
  booking_ref: `BK-${id}`,
  customer_name: `Renter ${id}`,
  customer_email: null,
  vehicle_id: "v1",
  vehicle_name: "Test Coupe",
  ...over,
});

const renderPayments = async () => {
  const view = render(<PaymentsSection />);
  await waitFor(() => expect(screen.getByLabelText("Payment totals")).toBeInTheDocument());
  return view;
};

beforeEach(() => {
  invoke.mockReset();
  invoke.mockImplementation(async (name: string) =>
    name === "stripe-payment-history"
      ? { data: { stripe_payments: [], local_payments: [], local_total: 0 }, error: null }
      : {
          data: {
            balance: { available: 500, pending: 40, unavailable: false, connected_account: true },
            payouts: [],
            summary: { total_collected: 900 },
          },
          error: null,
        },
  );
});

describe("'Try again' after a failed first load (P3)", () => {
  it("shows the loading state until the retry ends, never $0 or 'paid up'", async () => {
    let finishRetry: () => void = () => undefined;
    const refreshData = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          // What FleetContext does at once: it clears the error and refreshes in the background.
          fleet.current = { ...fleet.current, error: null, loading: false };
          finishRetry = resolve;
        }),
    );
    fleet.current = { bookings: [], payments: [], vehicles: [], loading: false, error: "Timeout", refreshData, isAllLocations: true };
    const { rerender } = await renderPayments();
    expect(screen.getByRole("heading", { name: "Open balances could not be loaded" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refreshData).toHaveBeenCalledWith(true);
    rerender(<PaymentsSection />);

    expect(screen.getByRole("status", { name: "Loading open balances" })).toBeInTheDocument();
    expect(screen.queryByText(/Every open booking is paid up/)).toBeNull();
    const cell = screen.getByTestId("kpi-balance-due");
    expect(cell).toHaveTextContent("Loading");
    expect(cell).not.toHaveTextContent("$0");
    expect(cell).not.toHaveTextContent("open booking");

    // The retry brings the rows back.
    fleet.current = { ...fleet.current, bookings: [booking("1")] };
    await act(async () => finishRetry());
    rerender(<PaymentsSection />);
    expect(screen.queryByRole("status", { name: "Loading open balances" })).toBeNull();
    expect(within(screen.getByTestId("kpi-balance-due")).getByText("1 open booking")).toBeInTheDocument();
    expect(screen.getByText("Renter 1")).toBeInTheDocument();
  });

  it("a retry that fails again shows the error again", async () => {
    let finishRetry: () => void = () => undefined;
    const refreshData = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          fleet.current = { ...fleet.current, error: null };
          finishRetry = resolve;
        }),
    );
    fleet.current = { bookings: [], payments: [], vehicles: [], loading: false, error: "Timeout", refreshData, isAllLocations: true };
    const { rerender } = await renderPayments();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    fleet.current = { ...fleet.current, error: "Timeout" };
    await act(async () => finishRetry());
    rerender(<PaymentsSection />);
    expect(screen.getByRole("heading", { name: "Open balances could not be loaded" })).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Loading open balances" })).toBeNull();
  });
});

describe("Balance due names the location it counts (P3)", () => {
  it("with a location chosen it says which; for every location it does not", async () => {
    fleet.current = {
      bookings: [booking("1"), booking("2")],
      payments: [],
      vehicles: [],
      loading: false,
      error: null,
      isAllLocations: false,
      currentLocation: { id: "loc-1", name: "Downtown" },
    };
    const view = await renderPayments();
    expect(within(screen.getByTestId("kpi-balance-due")).getByText("2 open bookings at Downtown")).toBeInTheDocument();
    // The Stripe figures stay team-wide and name no location.
    expect(screen.getByTestId("kpi-collected")).not.toHaveTextContent("Downtown");
    view.unmount();

    fleet.current = { ...fleet.current, isAllLocations: true };
    await renderPayments();
    expect(within(screen.getByTestId("kpi-balance-due")).getByText("2 open bookings")).toBeInTheDocument();
  });
});

describe("'Send payment link' only where the link can be sent", () => {
  it("is offered on a marketplace booking awaiting payment, and on no other marketplace booking", async () => {
    fleet.current = {
      bookings: [
        booking("awaiting", { booking_source: "marketplace", status: "pending_payment" }),
        booking("confirmed-mkt", { booking_source: "marketplace", status: "confirmed" }),
        booking("out-mkt", { booking_source: "marketplace", status: "active", start_date: "2026-11-30T10:00:00Z" }),
        booking("direct"),
      ],
      payments: [],
      vehicles: [],
      loading: false,
      error: null,
      isAllLocations: true,
    };
    await renderPayments();
    const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement;
    expect(within(row("Renter awaiting")).getByRole("button", { name: "Send payment link" })).toBeInTheDocument();
    for (const name of ["Renter confirmed-mkt", "Renter out-mkt"]) {
      expect(within(row(name)).queryByRole("button", { name: "Send payment link" })).toBeNull();
      // A marketplace booking is never recorded by hand either (it bypasses Exotiq's charge).
      expect(within(row(name)).queryByRole("button", { name: "Record payment" })).toBeNull();
    }
    expect(within(row("Renter direct")).getByRole("button", { name: "Record payment" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Send payment link" })).toHaveLength(1);
  });
});
