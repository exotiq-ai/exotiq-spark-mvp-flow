/**
 * Council round 16, C2 (commit check of d54436ca, P3): with a location chosen, the bookings filter keeps a
 * booking with no car and no pickup location, but the payments filter dropped that booking's payments, so a
 * $1,000 booking with $1,000 paid showed $1,000 owed on Home, Bookings → Payments and Vault. A payment now
 * follows its booking: it is kept exactly when its booking is.
 */
import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const state = vi.hoisted(() => ({
  fleet: {} as Record<string, unknown>,
  location: "loc-1",
}));
vi.mock("@/contexts/FleetContext", () => ({ useFleet: () => state.fleet }));
vi.mock("@/contexts/TeamContext", () => ({
  useTeam: () => ({ selectedLocationId: state.location, currentLocation: null, locations: [] }),
}));
vi.mock("@/contexts/TourDataContext", () => ({ useTourData: () => ({ tourActive: false, demoSnapshot: null }) }));

import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { outstandingBalances } from "@/lib/outstandingBalances";

const booking = (id: string, vehicle_id: string | null, pickup_location_id: string | null) => ({
  id,
  vehicle_id,
  pickup_location_id,
  status: "confirmed",
  start_date: "2026-12-10T10:00:00Z",
  total_value: 1000,
  booking_source: "direct",
});
const pay = (id: string, booking_id: string | null, amount: number) => ({
  id,
  booking_id,
  amount,
  payment_status: "completed",
  payment_type: "rental",
});

state.fleet = {
  vehicles: [
    { id: "v-here", location_id: "loc-1" },
    { id: "v-there", location_id: "loc-2" },
  ],
  bookings: [
    booking("no-car", null, null),
    booking("here-by-car", "v-here", null),
    booking("here-by-pickup", "v-there", "loc-1"),
    booking("there", "v-there", null),
  ],
  payments: [
    pay("p1", "no-car", 1000),
    pay("p2", "here-by-car", 400),
    pay("p3", "here-by-pickup", 1000),
    pay("p4", "there", 1000),
    pay("p5", null, 40),
  ],
  maintenance: [],
  damageClaims: [],
  inspections: [],
  revenue: { today: 0, month: 0, change: null },
};

describe("with a location chosen, a booking's payments follow the booking", () => {
  it("keeps the payments of every booking it keeps, the booking with no car included", () => {
    const { result } = renderHook(() => useLocationFilteredFleet());
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
    expect(ids(result.current.bookings)).toEqual(["no-car", "here-by-car", "here-by-pickup"]);
    expect(ids(result.current.payments)).toEqual(["p1", "p2", "p3"]);
  });

  it("so the booking paid in full owes nothing; only the part-paid one is owed", () => {
    const { result } = renderHook(() => useLocationFilteredFleet());
    const owed = outstandingBalances(result.current.bookings, result.current.payments);
    expect(owed.owed.map((r) => r.id)).toEqual(["here-by-car"]);
    expect(owed.total).toBe(600);
  });

  it("for every location, nothing is filtered", () => {
    state.location = "all";
    const { result } = renderHook(() => useLocationFilteredFleet());
    expect(result.current.payments).toHaveLength(5);
    state.location = "loc-1";
  });
});
