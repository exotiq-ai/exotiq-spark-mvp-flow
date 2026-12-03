/**
 * Council round 12 → 13, area X (opus-A R12-1, P2): "View details" on the hourly fleet alerts did nothing,
 * because the panel's type-to-route table knew none of the five types check-fleet-alerts writes. The table is
 * now a pure helper that covers every type the app's functions and triggers write; a type with no place to land
 * returns null and the panel draws no "View details" for it.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NOTIFICATION_TYPES_WITHOUT_ROUTE, notificationRoute } from "@/lib/notificationPanel";

const B = "booking-1";

describe("notificationRoute: where each stored notification lands", () => {
  it("fleet alerts: payments go to Bookings → Payments with the booking", () => {
    for (const t of ["payment_overdue", "deposit_due"]) {
      expect(notificationRoute(t, { ref: `${t}_${B}`, booking_id: B })).toEqual({
        module: "book",
        view: "payments",
        bookingId: B,
      });
    }
  });

  it("fleet alerts: pickups and returns open the booking", () => {
    for (const t of ["pending_pickup", "late_return"]) {
      expect(notificationRoute(t, { ref: `${t}_${B}`, booking_id: B })).toEqual({ module: "book", bookingId: B });
    }
  });

  it("fleet alerts: maintenance due goes to Fleet → Maintenance", () => {
    expect(notificationRoute("maintenance_due", { ref: "maintenance_due_m1", maintenance_id: "m1", vehicle_id: "v1" })).toEqual({
      module: "fleet",
      tab: "maintenance",
    });
  });

  it("keeps the routes the panel already used", () => {
    expect(notificationRoute("booking", { booking_id: B })).toEqual({ module: "book", bookingId: B });
    expect(notificationRoute("booking_update", { booking_id: B })).toEqual({ module: "book", bookingId: B });
    expect(notificationRoute("payment", { booking_id: B })).toEqual({ module: "book", view: "payments", bookingId: B });
    expect(notificationRoute("damage", { claim_id: "c1" })).toEqual({ module: "vault", view: "claims", damageClaimId: "c1" });
    expect(notificationRoute("damage_claim", { claim_id: "c1" })).toEqual({ module: "vault", view: "claims", damageClaimId: "c1" });
    expect(notificationRoute("maintenance", {})).toEqual({ module: "fleet", tab: "maintenance" });
    expect(notificationRoute("tenant_document_sent", { tenant_document_id: "d1" })).toEqual({ module: "vault", sign: "d1" });
    expect(notificationRoute("tenant_document_signed", { tenant_document_id: "d1" })).toEqual({ module: "vault", sign: "d1" });
    for (const t of ["identity_manual_review", "identity_verified", "identity_requires_input"]) {
      expect(notificationRoute(t, { customer_id: "k1" })).toEqual({ module: "vault", view: "verification", customerId: "k1" });
    }
  });

  it("leaves out an id that is missing, and does not need data to route", () => {
    expect(notificationRoute("payment", { subscription_id: "s1" })).toEqual({ module: "book", view: "payments" });
    expect(notificationRoute("late_return", null)).toEqual({ module: "book" });
  });

  it("returns null for a type with nowhere to land, and for an unknown type", () => {
    for (const t of NOTIFICATION_TYPES_WITHOUT_ROUTE) expect(notificationRoute(t, { any: "x" })).toBeNull();
    expect(notificationRoute("something_new", { booking_id: B })).toBeNull();
    expect(notificationRoute(undefined, { booking_id: B })).toBeNull();
  });
});

describe("every type the backend writes is known to the helper", () => {
  const root = resolve(__dirname, "..", "..", "supabase");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = resolve(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|sql)$/.test(e.name)) files.push(p);
    }
  };
  walk(resolve(root, "functions"));
  walk(resolve(root, "migrations"));

  const written = new Set<string>();
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    // SQL triggers: INSERT INTO [public.]notifications (user_id, type, …) VALUES (x, 'type', …
    for (const m of src.matchAll(/insert\s+into\s+(?:public\.)?notifications\s*\([^)]*\)\s*values\s*\(\s*[^,]+,\s*'([a-z_]+)'/gi)) {
      written.add(m[1]);
    }
    // Edge functions: the `type: "…"` of the row in each `.from("notifications").insert({ … })`; for an
    // `.insert(rows)`, the last `type: "…"` before it (where the rows are built); identity-webhook picks its type in
    // a ternary of "identity_…" words; check-fleet-alerts passes it to addAlert(ctx, "type", …).
    for (const m of src.matchAll(/from\(["']notifications["']\)\s*\.insert\(/g)) {
      const at = (m.index ?? 0) + m[0].length;
      const after = src.slice(at, at + 200).match(/^\s*\{[\s\S]*?\btype:\s*"([a-z_]+)"/);
      if (after) written.add(after[1]);
      else {
        const before = [...src.slice(Math.max(0, at - 1500), at).matchAll(/\btype:\s*"([a-z_]+)"/g)].pop();
        if (before) written.add(before[1]);
      }
    }
    for (const m of src.matchAll(/addAlert\(\s*ctx,\s*"([a-z_]+)"/g)) written.add(m[1]);
    if (/\btype:\s*notifyType\b/.test(src)) for (const m of src.matchAll(/\?\s*"(identity_[a-z_]+)"/g)) written.add(m[1]);
  }

  it("finds the five fleet alert types and the others the functions write", () => {
    for (const t of [
      "late_return", "pending_pickup", "payment_overdue", "deposit_due", "maintenance_due",
      "payment", "tenant_document_sent", "tenant_document_signed", "identity_verified", "identity_manual_review", "identity_requires_input", "role_change",
      "team_member_joined", "studio_hero_escalation", "booking", "booking_update", "damage", "mention",
    ]) {
      expect(written).toContain(t);
    }
  });

  it("each written type either routes or is listed as having no route", () => {
    const known = (t: string) =>
      notificationRoute(t, {}) !== null || (NOTIFICATION_TYPES_WITHOUT_ROUTE as readonly string[]).includes(t);
    const unknown = [...written].filter((t) => !known(t));
    expect(unknown).toEqual([]);
  });
});
