// Home's "Next 4 hours": pickups and returns in the window, and, when the window is empty, the next
// few beyond it so the section says when the next car moves instead of leaving a blank cell.

export interface UpcomingBookingLike {
  id: string;
  status: string | null;
  start_date: string;
  end_date: string;
  vehicle_name?: string | null;
  customer_name?: string | null;
}

export interface UpcomingMove {
  id: string;
  time: Date;
  label: string;
  kind: "pickup" | "return";
}

const PICKUP_STATUSES = new Set(["confirmed", "pending", "active"]);
const RETURN_STATUSES = new Set(["confirmed", "active"]);

/** Every pickup and return from `from` on (up to `until` when given), soonest first. */
export function upcomingMoves(
  bookings: readonly UpcomingBookingLike[],
  from: Date,
  until?: Date,
  limit = 3,
): UpcomingMove[] {
  const inWindow = (t: Date) => t >= from && (!until || t <= until);
  const items: UpcomingMove[] = [];
  for (const b of bookings) {
    const status = b.status ?? "";
    const start = new Date(b.start_date);
    const end = new Date(b.end_date);
    if (PICKUP_STATUSES.has(status) && inWindow(start)) {
      items.push({ id: `${b.id}-pu`, time: start, label: b.vehicle_name || b.customer_name || "Pickup", kind: "pickup" });
    }
    if (RETURN_STATUSES.has(status) && inWindow(end)) {
      items.push({ id: `${b.id}-rt`, time: end, label: b.vehicle_name || b.customer_name || "Return", kind: "return" });
    }
  }
  items.sort((a, b) => a.time.getTime() - b.time.getTime());
  return items.slice(0, limit);
}
