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
  /** "~12 min", or "-" when no inspection has both a start and an end time. */
  avgTime: string;
}

/** Fleet → Inspections. Empty until there is at least one inspection, review or damage item to count. */
export function inspectionKpis(stats: InspectionStatsInput): FleetKpi[] {
  if (stats.total === 0 && stats.pendingReview === 0 && stats.damageCount === 0) return [];

  const items: FleetKpi[] = [
    { key: "inspections-month", label: "Inspections this month", value: String(stats.total) },
    { key: "pending-review", label: "Waiting for review", value: String(stats.pendingReview) },
    { key: "damage-items", label: "Damage items recorded", value: String(stats.damageCount) },
  ];
  if (stats.avgTime && stats.avgTime !== "-") {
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

/** One line of advice under the average quality score. */
export function photoQualityHint(score: number): string {
  if (score >= 80) return "Excellent across the fleet";
  if (score >= 50) return "Good; some could be better";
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
      hint: photoQualityHint(stats.averageQualityScore),
      tone: stats.averageQualityScore < 50 ? "danger" : "default",
    });
  }
  return items;
}
