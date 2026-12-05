import { describe, expect, it } from "vitest";
import { paymentStatusBadge } from "@/lib/vaultPayments";

describe("paymentStatusBadge (Vault payment history)", () => {
  it("shows a paid row as a success badge with a capitalised word", () => {
    expect(paymentStatusBadge("completed")).toEqual({ label: "Completed", variant: "success" });
    expect(paymentStatusBadge("SUCCEEDED")).toEqual({ label: "Paid", variant: "success" });
  });

  it("shows waiting states as warnings and failures as destructive", () => {
    expect(paymentStatusBadge("pending")).toEqual({ label: "Pending", variant: "warning" });
    expect(paymentStatusBadge("processing")).toEqual({ label: "Processing", variant: "warning" });
    expect(paymentStatusBadge("failed")).toEqual({ label: "Failed", variant: "destructive" });
  });

  it("shows cancelled and refunded rows as neutral", () => {
    expect(paymentStatusBadge("canceled")).toEqual({ label: "Cancelled", variant: "neutral" });
    expect(paymentStatusBadge("cancelled")).toEqual({ label: "Cancelled", variant: "neutral" });
    expect(paymentStatusBadge("refunded")).toEqual({ label: "Refunded", variant: "neutral" });
  });

  it("never prints a raw database key: unknown values are humanised and neutral", () => {
    expect(paymentStatusBadge("requires_action")).toEqual({ label: "Requires action", variant: "neutral" });
    expect(paymentStatusBadge(null)).toEqual({ label: "Pending", variant: "warning" });
    expect(paymentStatusBadge("")).toEqual({ label: "Pending", variant: "warning" });
  });
});
