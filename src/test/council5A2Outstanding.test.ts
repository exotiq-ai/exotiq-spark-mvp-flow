/**
 * Council round 5, area A2: "outstanding" has one meaning.
 * Home said "38 balances outstanding · $79,286" and Bookings → Payments, one tap away, said
 * "$2,314,866 · 471 bookings": two rules. Both now read src/lib/outstandingBalances.ts.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bookingBalance, outstandingBalances } from "@/lib/outstandingBalances";
import { NEVER_PICKED_UP_LINK, outstandingBriefIssue } from "@/hooks/useDailyBrief";
import { moduleIdToPath, pathToModuleId } from "@/lib/moduleRoutes";
import { formatMoney } from "@/lib/format";

const now = new Date("2026-12-02T12:00:00Z");
const booking = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  status: "confirmed",
  start_date: "2026-12-10T10:00:00Z",
  total_value: 1000,
  booking_source: "direct",
  payment_due_at: null,
  ...over,
});
const pay = (booking_id: string, amount: number, over: Record<string, unknown> = {}) => ({
  booking_id,
  amount,
  payment_status: "completed",
  payment_type: "rental",
  ...over,
});

describe("what the operator is owed on one booking", () => {
  it("is the rental total less the operator's completed payments", () => {
    const b = bookingBalance(booking("a"), [pay("a", 300), pay("a", 200, { payment_status: "pending" })]);
    expect(b.totalPaid).toBe(300);
    expect(b.amountDue).toBe(700);
    expect(b.balancePaid).toBe(false);
  });

  it("never counts Exotiq's charge as the operator's money", () => {
    const b = bookingBalance(booking("a", { booking_source: "marketplace" }), [
      pay("a", 400, { payment_type: "fee" }),
      pay("a", 50, { payment_type: "extension_fees" }),
    ]);
    expect(b.totalPaid).toBe(0);
    expect(b.totalDue).toBe(1000);
    expect(b.amountDue).toBe(1000);
  });

  it("owes nothing once a marketplace charge was captured", () => {
    const b = bookingBalance(booking("a", { booking_source: "marketplace", paid_at: "2026-12-01T00:00:00Z" }), []);
    expect(b.balancePaid).toBe(true);
    expect(b.amountDue).toBe(0);
  });
});

describe("the outstanding list", () => {
  const bookings = [
    booking("owed-confirmed"),
    booking("owed-active", { status: "active", start_date: "2026-11-28T10:00:00Z" }),
    booking("owed-pending", { status: "pending" }),
    booking("paid", { status: "confirmed" }),
    booking("completed", { status: "completed" }),
    booking("cancelled", { status: "cancelled" }),
    booking("request", { status: "requested" }),
    booking("lapsed", { status: "payment_expired", booking_source: "marketplace" }),
  ];
  const payments = [pay("paid", 1000), pay("owed-confirmed", 250)];

  it("counts open bookings that still owe, and keeps lapsed payment windows apart", () => {
    const { owed, total, lapsed } = outstandingBalances(bookings, payments, now);
    expect(owed.map((r) => r.id).sort()).toEqual(["owed-active", "owed-confirmed", "owed-pending"]);
    expect(total).toBe(750 + 1000 + 1000);
    expect(lapsed.map((r) => r.id)).toEqual(["lapsed"]);
  });

  it("puts the overdue booking first (pickup passed, no deposit)", () => {
    const { owed } = outstandingBalances(bookings, payments, now);
    expect(owed[0].id).toBe("owed-active");
  });
});

describe("Home's row and the Payments summary agree", () => {
  const bookings = [
    booking("a", { start_date: "2026-11-20T10:00:00Z" }),
    booking("b", { total_value: 2500.4 }),
    booking("c", { status: "completed" }),
  ];
  const payments = [pay("a", 100)];
  const money = (v: number) => formatMoney(v);

  it("gives the same count and sum, and opens the first booking in the Payments list", () => {
    const rail = outstandingBalances(bookings, payments, now);
    const issue = outstandingBriefIssue(bookings, payments, now, money);
    expect(issue?.meta?.count).toBe(rail.owed.length);
    expect(issue?.meta?.amount).toBe(Math.round(rail.total));
    expect(issue?.meta?.bookingId).toBe(rail.owed[0].id);
    expect(issue?.title).toBe(`2 balances outstanding · ${money(Math.round(rail.total))}`);
  });

  it("has no row when nothing is owed", () => {
    expect(outstandingBriefIssue([booking("c", { status: "completed" })], [], now, money)).toBeNull();
  });

  it("Payments reads the same helper and keeps no rule of its own", () => {
    const src = readFileSync(resolve(__dirname, "../components/dashboard/PaymentTracker.tsx"), "utf8");
    expect(src).toContain("outstandingBalances(");
    expect(src).not.toMatch(/platform_fee_cents/);
  });

  it("the brief never builds money with a literal dollar sign", () => {
    const src = readFileSync(resolve(__dirname, "../hooks/useDailyBrief.ts"), "utf8");
    expect(src).not.toMatch(/\$\$\{/);
    expect(src).not.toContain("balance_due) > 0");
  });
});

describe("never picked up leads to a list of them", () => {
  it("links to Bookings filtered to never-picked-up bookings", () => {
    expect(moduleIdToPath(NEVER_PICKED_UP_LINK)).toBe("/dashboard/bookings?view=never-picked-up");
    expect(pathToModuleId("/dashboard/bookings")).toBe("book");
  });
});
