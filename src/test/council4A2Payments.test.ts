/**
 * Council round 4, area A2 (payments):
 * - Bookings whose payment window lapsed are listed together, after the others, under one heading
 *   that says it once (the same sentence used to sit under every one of them).
 * - On a phone the booking reference is its own line, never a line that opens with "·".
 * - The summary figures are the filter: the chosen one is marked pressed.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isPaymentWindowLapsed, groupLapsedPayments } from "@/lib/paymentDueStatus";

const row = (id: string, over: Partial<{ isMarketplace: boolean; status: string | null; balancePaid: boolean }> = {}) => ({
  id,
  isMarketplace: true,
  status: "pending_payment",
  balancePaid: false,
  ...over,
});

describe("lapsed payment windows", () => {
  it("is a marketplace booking whose payment window expired and is still unpaid", () => {
    expect(isPaymentWindowLapsed(row("a", { status: "payment_expired" }))).toBe(true);
    expect(isPaymentWindowLapsed(row("b"))).toBe(false);
    expect(isPaymentWindowLapsed(row("c", { status: "payment_expired", isMarketplace: false }))).toBe(false);
    expect(isPaymentWindowLapsed(row("d", { status: "payment_expired", balancePaid: true }))).toBe(false);
  });

  it("keeps the order inside each group and puts the lapsed ones last", () => {
    const rows = [
      row("1", { status: "payment_expired" }),
      row("2"),
      row("3", { status: "payment_expired" }),
      row("4", { isMarketplace: false, status: "confirmed" }),
    ];
    const { ordered, firstLapsedIndex, lapsedCount } = groupLapsedPayments(rows);
    expect(ordered.map((r) => r.id)).toEqual(["2", "4", "1", "3"]);
    expect(firstLapsedIndex).toBe(2);
    expect(lapsedCount).toBe(2);
  });

  it("reports no group when nothing lapsed", () => {
    const { firstLapsedIndex, lapsedCount } = groupLapsedPayments([row("1")]);
    expect(firstLapsedIndex).toBe(-1);
    expect(lapsedCount).toBe(0);
  });
});

describe("payments list source", () => {
  const src = readFileSync(resolve(__dirname, "../components/dashboard/PaymentTracker.tsx"), "utf8");

  it("says the lapsed sentence once, in the group heading, not per row", () => {
    expect(src.match(/Payment window lapsed/g)?.length).toBe(1);
  });

  it("puts the reference on its own line on a phone, with the dot from sm only", () => {
    expect(src).toContain('className="hidden sm:inline" aria-hidden="true"> · </span>');
    expect(src).toMatch(/block sm:inline[^"]*whitespace-nowrap/);
  });

  it("marks the chosen summary figure pressed and lets the rail size money by room", () => {
    expect(src).toContain("pressed: dueFilter === 'overdue'");
    expect(src).toContain("<KpiMoney");
    expect(src).not.toContain("listed below");
  });

  it("uses the shared empty state", () => {
    expect(src).toContain("<EmptyState");
    expect(src).not.toContain("w-12 h-12 mx-auto");
  });
});
