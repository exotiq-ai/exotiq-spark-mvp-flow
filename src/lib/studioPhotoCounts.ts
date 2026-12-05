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

export interface LiveRenderAttempt {
  jobId: string;
  attempt: number;
  status: string;
  createdAt: string;
  url: string | undefined;
  notes: string | null;
  /** A rejected render with its image still saved: Exotiq support may use it as the hero. */
  canUse: boolean;
}

/**
 * The car's live studio renders (render-studio-hero jobs), newest first, with the saved image and the reason the
 * review gave. Archived jobs (after a counter reset) are left out.
 */
export function liveRenderAttempts(
  jobs: Array<{
    id: string; vehicle_id: string; status: string; attempt_number: number; created_at: string; archived_at: string | null;
    render_photo_id?: string | null; review_details?: unknown; error?: string | null;
  }>,
  photos: Array<{ id: string; url: string }>,
  vehicleId: string,
): LiveRenderAttempt[] {
  return jobs
    .filter((j) => j.vehicle_id === vehicleId && !j.archived_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((j) => {
      const url = j.render_photo_id ? photos.find((p) => p.id === j.render_photo_id)?.url : undefined;
      const details = j.review_details as { notes?: unknown } | null | undefined;
      const notes = typeof details?.notes === 'string' && details.notes ? details.notes : (j.error ?? null);
      return {
        jobId: j.id,
        attempt: j.attempt_number,
        status: j.status,
        createdAt: j.created_at,
        url,
        notes,
        canUse: Boolean(url) && (j.status === 'failed' || j.status === 'escalated'),
      };
    });
}
