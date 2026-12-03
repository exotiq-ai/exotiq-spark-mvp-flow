/**
 * Council round 14 → 15, area T: Vault → Payments.
 * - opus-B R14-1: "Balance due" and "Awaiting payment" used the stripe-get-balance function's own rule, which
 *   left out cars that are out (`active`) and counted unapproved requests, so Vault and Home showed two amounts
 *   owed. Both now come from src/lib/outstandingBalances.ts on the rows Home reads (src/lib/vaultBalanceDue.ts);
 *   the function still gives the Stripe balance and "Total collected".
 * - opus-B R14-4: an Exotiq-charge row had a faint `bg-muted/40` band on the grey page; it has no fill now.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { outstandingBalances } from "@/lib/outstandingBalances";
import { outstandingBriefIssue } from "@/hooks/useDailyBrief";
import { vaultBalanceDue } from "@/lib/vaultBalanceDue";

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

const now = new Date("2026-12-03T12:00:00Z");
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
  vehicle_name: null,
  ...over,
});
const pay = (booking_id: string, amount: number, over: Record<string, unknown> = {}) => ({
  booking_id,
  amount,
  payment_status: "completed",
  payment_type: "rental",
  ...over,
});

// Invented rows covering every case the two rules disagreed on.
const bookings = [
  booking("out", { status: "active", start_date: "2026-11-30T10:00:00Z", total_value: 2400 }), // car is out, owes
  booking("confirmed", { total_value: 1500 }), // owes 1,500 less 400 paid
  booking("awaiting", { status: "pending_payment", total_value: 700 }),
  booking("request", { status: "requested", total_value: 9000 }), // not approved: not owed
  booking("captured", { booking_source: "marketplace", paid_at: "2026-12-01T00:00:00Z", total_value: 3000 }),
  booking("lapsed", { status: "payment_expired", booking_source: "marketplace", total_value: 800 }),
  booking("done", { status: "completed", total_value: 5000 }),
  booking("cancelled", { status: "cancelled", total_value: 600 }),
  booking("paid", { total_value: 300 }),
];
const payments = [
  pay("confirmed", 400),
  // Exotiq's charge on a booking is never the operator's money (src/lib/paymentLegs.ts).
  pay("confirmed", 250, { payment_type: "fee" }),
  pay("out", 100, { payment_type: "extension_fees" }),
  pay("paid", 300),
];
const vehicles = [{ id: "v1", name: "Test Coupe" }];

describe("Vault's Balance due is Home's figure for the same rows (opus-B R14-1)", () => {
  it("gives the same sum and count as Home's 'N balances outstanding' and the shared rule", () => {
    const vault = vaultBalanceDue(bookings, payments, vehicles, now);
    const home = outstandingBriefIssue(bookings, payments, now, (n) => `$${n}`);
    const rule = outstandingBalances(bookings, payments, now);

    expect(vault.count).toBe(home?.meta?.count);
    expect(Math.round(vault.total)).toBe(home?.meta?.amount);
    expect(vault.count).toBe(rule.owed.length);
    expect(vault.total).toBe(rule.total);
    // 2,400 (out) + 1,100 (confirmed, the fee left out) + 700 (awaiting payment).
    expect(vault.total).toBe(4200);
    expect(vault.count).toBe(3);
  });

  it("lists the car that is out and leaves out requests, captured, lapsed, closed and paid bookings", () => {
    const ids = vaultBalanceDue(bookings, payments, vehicles, now).rows.map((r) => r.id);
    expect(ids).toEqual(rule().owed.map((r) => r.id));
    expect(ids).toContain("out");
    for (const id of ["request", "captured", "lapsed", "done", "cancelled", "paid"]) expect(ids).not.toContain(id);
  });

  it("gives each row what is owed, the operator's total and a car name", () => {
    const row = vaultBalanceDue(bookings, payments, vehicles, now).rows.find((r) => r.id === "confirmed");
    expect(row).toMatchObject({ amount_due: 1100, total_value: 1500, vehicle_name: "Test Coupe", booking_ref: "BK-confirmed" });
  });
});

const rule = () => outstandingBalances(bookings, payments, now);

describe("Vault → Payments on the page (opus-B R14-1, R14-4)", () => {
  const fee = {
    id: "p-fee",
    amount: 7,
    payment_type: "fee",
    payment_method: "card",
    payment_status: "completed",
    transaction_date: "2026-11-13T10:00:00Z",
    created_at: "2026-11-13T10:00:00Z",
    notes: null,
    bookings: { customer_name: "Avery Example", customer_email: null, vehicle_id: "v1", vehicles: { name: "Demo", make: "Audi", model: "S8" } },
  };

  beforeEach(() => {
    invoke.mockReset();
    // The function's own (old) rule says something else; Vault must not read it.
    invoke.mockImplementation(async (name: string) =>
      name === "stripe-payment-history"
        ? { data: { stripe_payments: [], local_payments: [fee], local_total: 1 }, error: null }
        : {
            data: {
              balance: { available: 500, pending: 40, unavailable: false, connected_account: true },
              payouts: [],
              summary: {
                total_collected: 900,
                balance_due: 351783,
                balance_due_count: 54,
                outstanding: [{ ...booking("request", { status: "requested" }), amount_due: 9000 }],
              },
            },
            error: null,
          },
    );
    fleet.current = { bookings, payments, vehicles, loading: false, error: null };
  });

  const renderPayments = async () => {
    const { PaymentsSection } = await import("@/components/dashboard/PaymentsSection");
    render(<PaymentsSection />);
    await waitFor(() => expect(screen.getByLabelText("Payment totals")).toBeInTheDocument());
  };

  it("shows the shared rule's figure and count, and its list: the car that is out, never the request", async () => {
    await renderPayments();
    const owed = rule();
    const cell = screen.getByTestId("kpi-balance-due");
    expect(within(cell).getByRole("button")).toHaveTextContent(`$${owed.total.toLocaleString("en-US")}`);
    expect(within(cell).getByText(`${owed.owed.length} open bookings`)).toBeInTheDocument();
    // "Total collected" still comes from the function.
    expect(within(screen.getByTestId("kpi-collected")).getByText("$900")).toBeInTheDocument();

    const list = screen.getByRole("heading", { name: "Awaiting payment" }).closest("section") as HTMLElement;
    expect(within(list).getByText("Renter out")).toBeInTheDocument();
    expect(within(list).queryByText("Renter request")).toBeNull();
    expect(within(list).getAllByRole("listitem")).toHaveLength(owed.owed.length);
  });

  it("says one open booking in the singular", async () => {
    fleet.current = { bookings: [booking("awaiting", { status: "pending_payment" })], payments: [], vehicles, loading: false, error: null };
    await renderPayments();
    expect(within(screen.getByTestId("kpi-balance-due")).getByText("1 open booking")).toBeInTheDocument();
  });

  it("waits for the fleet data, and says it could not load when nothing came back", async () => {
    fleet.current = { bookings: [], payments: [], vehicles: [], loading: true, error: null };
    const { PaymentsSection } = await import("@/components/dashboard/PaymentsSection");
    const view = render(<PaymentsSection />);
    expect(screen.getByRole("status", { name: "Loading open balances" })).toBeInTheDocument();
    view.unmount();

    fleet.current = { bookings: [], payments: [], vehicles: [], loading: false, error: "Timeout", refreshData: vi.fn() };
    render(<PaymentsSection />);
    expect(screen.getByRole("heading", { name: "Open balances could not be loaded" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Nothing awaiting payment" })).toBeNull();
    await waitFor(() => expect(screen.getByLabelText("Payment totals")).toBeInTheDocument());
  });

  it("draws an Exotiq charge without a fill: its words and muted text mark it", async () => {
    await renderPayments();
    const row = (await screen.findByText(/Exotiq charge, not your revenue/)).closest("li") as HTMLElement;
    expect(row.className).not.toMatch(/\bbg-muted/);
    expect(row.className).toContain("text-muted-foreground");
  });
});
