// Settings → Marketplace: order and wording for the per-vehicle readiness list.

interface ReadinessVehicle {
  id: string;
  label: string;
  ready: boolean;
}

/**
 * Vehicles that still need work first (they are the reason to open this list), each group by name.
 * Returns a new array.
 */
export function orderVehiclesForReadiness<T extends ReadinessVehicle>(vehicles: readonly T[]): T[] {
  return [...vehicles].sort((a, b) => {
    if (a.ready !== b.ready) return a.ready ? 1 : -1;
    return a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
  });
}

/**
 * The badge beside a vehicle. `marketplace_visible` is the vehicle's own "list me" switch; a bare
 * "Visible" beside a red "not ready" mark read as a contradiction. Null: the switch is off, no badge.
 */
export function vehicleListingLabel(vehicle: { ready: boolean; marketplace_visible: boolean }): string | null {
  if (!vehicle.marketplace_visible) return null;
  return vehicle.ready ? 'Listed' : 'Listing on · not ready';
}
