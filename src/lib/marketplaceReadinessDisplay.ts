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
 * The badge beside a vehicle, or null for none. Only a ready vehicle has one: "Listed" (its own "list me"
 * switch is on) or "Ready" (it is off). A vehicle that is not ready has no badge: its row says what it needs,
 * and under the "Not ready" filter a badge on every row repeated what the filter says (35 rows of
 * "Listing on · not ready").
 */
export function vehicleListingBadge(vehicle: {
  ready: boolean;
  marketplace_visible: boolean;
}): { label: string; variant: 'success' | 'neutral' } | null {
  if (!vehicle.ready) return null;
  return vehicle.marketplace_visible ? { label: 'Listed', variant: 'success' } : { label: 'Ready', variant: 'neutral' };
}

/** Rows shown at first in the vehicle list, and added by each "Show more", as in every other long list. */
export const READINESS_PAGE_SIZE = 25;

/** The checklist key for the platform fee: it comes from the fee record, not from the readiness checks. */
export const PLATFORM_FEE_CHECK = 'platform_fee_confirmed';

export interface GoLiveChecklist {
  /** Every line of the checklist in order, the platform fee last. */
  items: Array<{ key: string; ok: boolean }>;
  passing: number;
  total: number;
  /** True when every line, the fee included, is done. */
  done: boolean;
  /** 0–100, for the progress bar shown while the list is unfinished. */
  progress: number;
}

/**
 * The go-live checklist as one list. The platform fee used to be drawn under the list but left out of the
 * count, so the header said "9/9 complete" above a tenth line, and "Show" appeared to have shown one already.
 */
export function goLiveChecklist(
  teamChecks: Record<string, boolean> | null | undefined,
  feeConfirmed: boolean,
): GoLiveChecklist {
  const items = [
    ...Object.entries(teamChecks ?? {}).map(([key, ok]) => ({ key, ok: !!ok })),
    { key: PLATFORM_FEE_CHECK, ok: feeConfirmed },
  ];
  const passing = items.filter((item) => item.ok).length;
  const total = items.length;
  return { items, passing, total, done: passing === total, progress: Math.round((passing / total) * 100) };
}

// What a vehicle still needs, in the words that follow "Needs:". The check labels are written as done
// statements ("Hero photo uploaded"), which read wrongly in a to-do line.
const VEHICLE_NEEDS: Record<string, string> = {
  hero_photo_set: 'hero photo',
  photos_min_5: 'at least 5 photos',
  rate_set: 'daily rate',
  location_set: 'pickup location',
  status_available: 'status set to available',
  not_archived: 'to be unarchived',
};

/**
 * One line that says what a not-ready vehicle is missing, so the list can be read without opening each row
 * (35 rows all said "Listing on · not ready"). Null when nothing is failing, or the checks are not known.
 */
export function vehicleNeedsSummary(checks: Record<string, boolean> | null | undefined): string | null {
  const needs = Object.entries(checks ?? {})
    .filter(([, ok]) => !ok)
    .map(([key]) => VEHICLE_NEEDS[key] ?? key.replace(/_+/g, ' ').trim());
  return needs.length ? `Needs: ${needs.join(', ')}` : null;
}
