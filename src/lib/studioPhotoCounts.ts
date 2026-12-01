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

/**
 * The image shown beside a studio test render: the photo the render actually used (first of its
 * source_photo_ids) when it is known, otherwise the screen's own guess, labelled as such.
 */
export function renderSourcePhoto(
  candidate: { source_photo_ids?: string[] | null } | null | undefined,
  photos: Array<{ id: string; url: string }>,
  guessUrl?: string,
): { url: string | undefined; label: string } {
  const used = candidate?.source_photo_ids?.[0];
  const photo = used ? photos.find((p) => p.id === used) : undefined;
  return photo ? { url: photo.url, label: 'Photo used' } : { url: guessUrl, label: 'Original reference' };
}
