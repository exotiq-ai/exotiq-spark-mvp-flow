/**
 * Which figures the Fleet tabs put in their summary rail (src/components/common/KpiRail).
 * The rule is the same on every tab: a figure that has nothing to say is left out, and a rail
 * with nothing to say is not drawn at all.
 */

export type FleetKpiTone = "default" | "success" | "warning" | "danger";

export interface FleetKpi {
  key: string;
  label: string;
  value: string;
  hint?: string;
  tone?: FleetKpiTone;
}

export interface InspectionStatsInput {
  /** Inspections started this month. */
  total: number;
  pendingReview: number;
  damageCount: number;
  /** From formatAverageInspectionTime: "~12 min", "< 1 min", or "—" when nothing has been timed. */
  avgTime: string;
}

/** Shown when no inspection has both a start and an end time. */
export const NO_INSPECTION_TIME = "—";

/**
 * The average inspection time as words. A rounded "~0 min" read as broken data: under a minute is
 * "< 1 min", and with nothing timed there is no figure at all.
 */
export function formatAverageInspectionTime(averageMs: number | null | undefined): string {
  if (averageMs == null || !Number.isFinite(averageMs) || averageMs < 0) return NO_INSPECTION_TIME;
  const minutes = averageMs / 60000;
  if (minutes < 1) return "< 1 min";
  return `~${Math.round(minutes)} min`;
}

/** The mean of the timed inspections in ms, or null when none has both timestamps (or the pair is reversed). */
export function averageInspectionMs(
  inspections: Array<{ started_at?: string | null; completed_at?: string | null }>,
): number | null {
  const spans = inspections
    .filter((i) => i.started_at && i.completed_at)
    .map((i) => new Date(i.completed_at as string).getTime() - new Date(i.started_at as string).getTime())
    .filter((ms) => Number.isFinite(ms) && ms >= 0);
  if (spans.length === 0) return null;
  return spans.reduce((sum, ms) => sum + ms, 0) / spans.length;
}

/** Fleet → Inspections. Empty until there is at least one inspection, review or damage item to count. */
export function inspectionKpis(stats: InspectionStatsInput): FleetKpi[] {
  if (stats.total === 0 && stats.pendingReview === 0 && stats.damageCount === 0) return [];

  const items: FleetKpi[] = [
    { key: "inspections-month", label: "Inspections this month", value: String(stats.total) },
    { key: "pending-review", label: "Waiting for review", value: String(stats.pendingReview) },
    { key: "damage-items", label: "Damage items recorded", value: String(stats.damageCount) },
  ];
  if (stats.avgTime && stats.avgTime !== "-" && stats.avgTime !== NO_INSPECTION_TIME) {
    items.push({ key: "avg-time", label: "Average time", value: stats.avgTime });
  }
  return items;
}

export interface PhotoStatsInput {
  totalPhotos: number;
  vehiclesWithPhotos: number;
  heroPhotos: number;
  /** 0–100; 0 when no photo has been scored yet. */
  averageQualityScore: number;
}

/**
 * One line under the average quality score. The score is the average of the photos that exist, so
 * the line speaks of those photos, never of the fleet (round 4: "Excellent across the fleet" above
 * "30 vehicles have no photos").
 */
export function photoQualityHint(score: number, photoCount?: number): string {
  const across = photoCount && photoCount > 0
    ? ` across ${photoCount.toLocaleString("en-US")} ${photoCount === 1 ? "photo" : "photos"}`
    : "";
  if (score >= 80) return `Excellent${across}`;
  if (score >= 50) return `Good${across}; some could be better`;
  return "Some photos are worth retaking";
}

/** Fleet → Photos. Empty until there is a photo (the empty state below says the rest). */
export function photoKpis(stats: PhotoStatsInput, vehicleCount: number): FleetKpi[] {
  if (stats.totalPhotos === 0) return [];

  const items: FleetKpi[] = [
    { key: "photos", label: "Photos", value: stats.totalPhotos.toLocaleString("en-US") },
    {
      key: "vehicles-with-photos",
      label: "Vehicles with photos",
      value: String(stats.vehiclesWithPhotos),
      hint: `of ${vehicleCount}`,
    },
    {
      key: "hero-photos",
      label: "Hero photos set",
      value: String(stats.heroPhotos),
      hint: `of ${vehicleCount}`,
    },
  ];
  // A score of 0 means nothing has been scored, not that the photos are bad.
  if (stats.averageQualityScore > 0) {
    items.push({
      key: "photo-quality",
      label: "Average photo quality",
      value: `${stats.averageQualityScore}%`,
      hint: photoQualityHint(stats.averageQualityScore, stats.totalPhotos),
      tone: stats.averageQualityScore < 50 ? "danger" : "default",
    });
  }
  return items;
}

/**
 * Photo coverage of the vehicles on screen: one source for "N vehicles without photos", the list
 * under it, its "Show all N" button and the "Vehicles with photos" figure. (The line and the list
 * used to come from two places and disagreed by the archived cars.)
 */
export function photoCoverage<T extends { id: string }>(
  vehicles: T[],
  photoCountByVehicle: Record<string, number | undefined>,
): { missing: T[]; withPhotos: number } {
  const missing = vehicles.filter((v) => !photoCountByVehicle[v.id]);
  return { missing, withPhotos: vehicles.length - missing.length };
}

/** "1 vehicle has no photos" / "30 vehicles have no photos". */
export function missingPhotosLine(count: number): string {
  return count === 1 ? "1 vehicle has no photos" : `${count} vehicles have no photos`;
}
