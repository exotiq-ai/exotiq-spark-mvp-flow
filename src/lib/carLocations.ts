/**
 * Which location a car stands at, for lists that can show cars from more than one location (MotorIQ with
 * "All locations"). Two cars can share a name ("BMW M8 Competition" in two places, at two rates); with the
 * location on the row the operator can tell which one they are opening.
 *
 * The label is the team location's name (the vehicle's `location_id`), else the vehicle's own location text.
 * Labels are given only when the cars in view stand at more than one location: with one location in view
 * (or one chosen in the header) the location says nothing, so the map is empty.
 */

export interface CarLocationVehicle {
  id: string;
  location_id?: string | null;
  location?: string | null;
}

export interface CarLocationPlace {
  id: string;
  name: string;
}

export function carLocationLabels(
  carIds: readonly string[],
  vehicles: readonly CarLocationVehicle[] | null | undefined,
  locations: readonly CarLocationPlace[] | null | undefined,
): Map<string, string> {
  const byId = new Map((vehicles ?? []).map((v) => [v.id, v]));
  const placeName = new Map((locations ?? []).map((l) => [l.id, l.name.trim()]));
  const labels = new Map<string, string>();
  for (const id of carIds) {
    const v = byId.get(id);
    if (!v) continue;
    const label = (v.location_id ? placeName.get(v.location_id) : undefined) || v.location?.trim() || "";
    if (label) labels.set(id, label);
  }
  return new Set(labels.values()).size > 1 ? labels : new Map();
}
