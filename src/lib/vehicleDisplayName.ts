// One name per car on every screen (council round 6): Home, Bookings, Fleet and Inspections used three
// rules, so the car in Home's overdue alert ("Audi S8 Plus") was "2017 Audi S8" on Bookings.

export interface VehicleNameLike {
  id?: string;
  name?: string | null;
  year?: number | null;
  make?: string | null;
  model?: string | null;
}

/** The fleet's name for the car, else "year make model", else a stored name (imports), else "Unknown vehicle". */
export function vehicleDisplayName(vehicle: VehicleNameLike | null | undefined, fallbackName?: string | null): string {
  const name = vehicle?.name?.trim();
  if (name) return name;
  const built = vehicle ? [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ').trim() : '';
  if (built) return built;
  return fallbackName?.trim() || 'Unknown vehicle';
}

/** A booking's car: found in the fleet by id first, the booking's stored `vehicle_name` second. */
export function bookingVehicleName(
  booking: { vehicle_id?: string | null; vehicle_name?: string | null },
  vehicles: readonly VehicleNameLike[],
): string {
  const vehicle = booking.vehicle_id ? vehicles.find((v) => v.id === booking.vehicle_id) : undefined;
  return vehicleDisplayName(vehicle, booking.vehicle_name);
}
