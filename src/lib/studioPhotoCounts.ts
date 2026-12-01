// Studio hero helpers for the operator app.

/**
 * Whether a vehicle photo counts toward the car's photo total. Studio renders that were never shown (failed or
 * still waiting for review) are saved hidden; they are not photos the operator has.
 */
export function countsTowardPhotos(photo: { source?: string | null; is_visible?: boolean | null }): boolean {
  return !(photo.source === 'studio_render' && photo.is_visible === false);
}

/** Label for a car in the Super Admin studio review picker; the photo count tells same-name cars apart. */
export function studioVehicleLabel(v: { year: number | null; make: string; model: string }, photoCount: number): string {
  const name = [v.year, v.make, v.model].filter(Boolean).join(' ');
  const photos = photoCount === 0 ? 'no photos' : `${photoCount} photo${photoCount === 1 ? '' : 's'}`;
  return `${name} · ${photos}`;
}
