/**
 * Council round 16, C2 (commit check of d54436ca, P2): the fleet loaded only bookings that ended in the last
 * 90 days, so an unpaid booking dropped out of Home, Bookings → Payments and Vault's Balance due 90 days after
 * it ended, without being paid. Both bookings queries (the first load and the realtime refresh) now also load
 * every booking in an owed status (src/lib/outstandingBalances.ts), whatever its end date. One `or` filter in
 * one query: a row matches once, so nothing is listed twice.
 */
import { describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { OWED_STATUSES, bookingsInViewFilter } from "@/lib/outstandingBalances";

type Op = [string, unknown[]];
type Query = { table: string; ops: Op[] };
type Rows = { data: unknown[]; error: null };
type Chain = { [method: string]: (...args: unknown[]) => Chain } & PromiseLike<Rows>;

const db = vi.hoisted(() => ({ queries: [] as { table: string; ops: [string, unknown[]][] }[] }));

/** A query builder that records every call and answers with no rows. */
const chain = (table: string): Chain => {
  const query: Query = { table, ops: [] };
  db.queries.push(query);
  const result: Rows = { data: [], error: null };
  const proxy: Chain = new Proxy({} as Chain, {
    get(_target, prop) {
      if (prop === "then") {
        return (resolve: (v: Rows) => unknown, reject: (e: unknown) => unknown) =>
          Promise.resolve(result).then(resolve, reject);
      }
      return (...args: unknown[]) => {
        query.ops.push([String(prop), args]);
        return proxy;
      };
    },
  });
  return proxy;
};

vi.mock("@/integrations/supabase/client", () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    supabase: {
      from: (table: string) => chain(table),
      auth: {
        getSession: async () => ({
          data: { session: { user: { id: "u1" }, expires_at: Math.floor(Date.now() / 1000) + 3600 } },
          error: null,
        }),
        refreshSession: async () => ({ error: null }),
      },
      channel: () => channel,
      removeChannel: () => undefined,
      functions: { invoke: async () => ({ data: null, error: null }) },
      rpc: async () => ({ data: null, error: null }),
    },
  };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" }, loading: false }) }));
vi.mock("@/contexts/TeamContext", () => ({
  useTeam: () => ({ currentTeam: { id: "team-1" }, selectedLocationId: "all", loading: false }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: () => undefined }) }));
vi.mock("canvas-confetti", () => ({ default: () => undefined }));

import { FleetProvider, useFleet } from "@/contexts/FleetContext";

describe("the fleet loads every booking that may still owe money (P2)", () => {
  it("the filter keeps the 90-day window and adds the owed statuses, whatever the end date", () => {
    expect(OWED_STATUSES).toEqual(["pending", "pending_payment", "confirmed", "active"]);
    expect(bookingsInViewFilter("2026-09-04T12:00:00.000Z")).toBe(
      "end_date.gte.2026-09-04T12:00:00.000Z,status.in.(pending,pending_payment,confirmed,active)",
    );
  });

  it("both bookings queries use it: the first load and the realtime refresh", async () => {
    db.queries.length = 0;
    const { result } = renderHook(() => useFleet(), { wrapper: FleetProvider });
    await waitFor(() => expect(result.current.loading).toBe(false));

    const bookingQueries = () => db.queries.filter((q) => q.table === "bookings");
    const check = (q: Query) => {
      const or = q.ops.filter(([op]) => op === "or");
      expect(or).toHaveLength(1);
      const filter = String(or[0][1][0]);
      expect(filter).toMatch(
        /^end_date\.gte\.\d{4}-\d{2}-\d{2}T[\d:.]+Z,status\.in\.\(pending,pending_payment,confirmed,active\)$/,
      );
      // The window still starts 90 days back.
      const start = Date.parse(filter.slice("end_date.gte.".length, filter.indexOf(",")));
      expect(Math.round((Date.now() - start) / 86_400_000)).toBe(90);
      // No second filter on the end date, which would drop an old unpaid booking again.
      expect(q.ops.some(([op, args]) => op !== "or" && args[0] === "end_date")).toBe(false);
      // Still the team's rows, in a stable order for paging.
      expect(q.ops).toContainEqual(["eq", ["team_id", "team-1"]]);
      expect(q.ops.filter(([op]) => op === "order").map(([, args]) => args[0])).toEqual(["start_date", "id"]);
    };

    expect(bookingQueries()).toHaveLength(1);
    check(bookingQueries()[0]);

    act(() => result.current.refreshBookings());
    await waitFor(() => expect(bookingQueries()).toHaveLength(2));
    check(bookingQueries()[1]);
  });
});
