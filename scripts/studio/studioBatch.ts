// Decisions for the studio hero batch runner (render-fleet-heroes.ts), kept free of I/O so they can be tested.
// The runner renders a team's cars one at a time through the live `render-studio-hero` edge function; this file
// decides which cars to render, what a reply from the function means, and what to do next.
import { isRealVehiclePhoto } from "../../supabase/functions/_shared/studioHeroPlan.ts";

/** Same cap as the edge function (STUDIO_HERO_MAX_ATTEMPTS): renders per car, counted over its non-archived jobs. */
export const MAX_ATTEMPTS = 3;
/** Cars listed under this daily rate are test cars (the $2 test listings) and are never rendered. */
export const DEFAULT_MIN_RATE = 100;

export interface BatchPhoto {
  id: string;
  url: string | null;
  source: string | null;
  photo_type: string | null;
  original_filename: string | null;
}

export interface BatchCar {
  id: string;
  year: number | null;
  make: string;
  model: string;
  current_rate: number | null;
  image_url: string | null;
  archived_at: string | null;
  trashed_at: string | null;
  photos: BatchPhoto[];
  /** Non-archived hero_render_jobs rows: each one used one of the car's renders. */
  liveJobs: number;
}

export interface PlanOptions {
  minRate: number;
  /** Register the car's listing image (vehicles.image_url) as its hero photo row when it has no photo row to render from. */
  registerImageUrl: boolean;
  /** Also register a listing image that was made by the old text-to-image generator (owner's decision, demo cars only). */
  useGeneratedImages: boolean;
  /** Render again a car whose hero is already a studio render. */
  rerender: boolean;
}

export type CarPlan =
  | { action: "render"; rendersLeft: number }
  | { action: "register_then_render"; rendersLeft: number }
  | { action: "skip"; reason: string };

export const carLabel = (c: Pick<BatchCar, "year" | "make" | "model">) =>
  `${c.year ? `${c.year} ` : ""}${c.make} ${c.model}`.trim();

/** An image made by the old text-to-image hero generator (#67 removed it): stored under a `generated/` folder. */
export function isGeneratedImageUrl(url: string | null | undefined): boolean {
  return !!url && /\/vehicle-photos\/(?:[^/]+\/)?generated\//.test(url);
}

export function planCar(car: BatchCar, opts: PlanOptions): CarPlan {
  if (car.archived_at || car.trashed_at) return { action: "skip", reason: "archived" };
  if ((car.current_rate ?? 0) < opts.minRate) return { action: "skip", reason: `test car (rate under $${opts.minRate}/day)` };
  const rendersLeft = Math.max(0, MAX_ATTEMPTS - car.liveJobs);
  if (rendersLeft === 0) return { action: "skip", reason: `no renders left (${MAX_ATTEMPTS} used)` };
  const hero = car.photos.find((p) => p.photo_type === "hero");
  if (hero?.source === "studio_render" && !opts.rerender) return { action: "skip", reason: "hero is already a studio render" };
  if (car.photos.some(isRealVehiclePhoto)) return { action: "render", rendersLeft };

  // Nothing the function can render from. The listing image may be registered as the car's hero photo row.
  if (!car.image_url) return { action: "skip", reason: "no photo and no listing image" };
  if (car.photos.some((p) => p.url === car.image_url)) {
    return { action: "skip", reason: "its only image is marked as generated (source or file name), not a photo" };
  }
  if (!opts.registerImageUrl) return { action: "skip", reason: "no photo row (listing image only; see --register-image-url)" };
  if (isGeneratedImageUrl(car.image_url) && !opts.useGeneratedImages) {
    return { action: "skip", reason: "listing image is AI-generated, not a photo (see --use-generated-images)" };
  }
  return { action: "register_then_render", rendersLeft };
}

/** Storage path inside the vehicle-photos bucket for a public URL, or null for an image stored elsewhere. */
export function storagePathFromUrl(url: string): string | null {
  const m = url.match(/\/storage\/v1\/object\/public\/vehicle-photos\/([^?#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * The hero photo row that makes a listing image renderable. It is the image already shown as the car's hero
 * (vehicles.image_url), so nothing on screen changes until a render passes. The row says where it came from.
 * vehicle_photos.source allows only uploaded / generated / enhanced / studio_render, and the function never
 * renders from "generated", so a generated listing image is stored as "uploaded" with its origin in ai_analysis.
 */
export function registrationRow(car: BatchCar, userId: string, teamId: string, at: string) {
  const url = car.image_url!;
  const ext = (url.match(/\.(jpe?g|png|webp)(?:[?#]|$)/i)?.[1] ?? "jpg").toLowerCase();
  return {
    vehicle_id: car.id,
    user_id: userId,
    team_id: teamId,
    url,
    storage_path: storagePathFromUrl(url) ?? url,
    photo_type: "hero",
    display_order: 0,
    is_visible: true,
    is_vehicle_confirmed: true,
    source: "uploaded",
    original_filename: `listing-image-${car.id}.${ext}`,
    ai_analysis: {
      registered_by: "studio-batch",
      origin: "vehicles.image_url",
      origin_generated: isGeneratedImageUrl(url),
      registered_at: at,
    },
  };
}

// ---- replies from render-studio-hero ---------------------------------------------------------------------------

export interface RenderReplyBody {
  success?: boolean;
  error?: string;
  reason?: string;
  qcFailed?: boolean;
  escalated?: boolean;
  reviewPending?: boolean;
  paintConflict?: boolean;
  failures?: string[];
  attemptsUsed?: number;
  attemptsRemaining?: number;
  imageUrl?: string;
  photoId?: string;
  detail?: string;
}

export type Reply =
  /** Rendered, reviewed and promoted to hero. */
  | { kind: "pass"; imageUrl: string | null }
  /** Rendered but the review failed it; the car's current hero is unchanged. One render used. */
  | { kind: "qc_failed"; failures: string[]; rendersLeft: number | null }
  /** The third render failed (or none were left): support has been notified. */
  | { kind: "escalated"; failures: string[] }
  /** Rendered, but the review could not run; the job waits for a re-review. One render used. */
  | { kind: "waiting"; error: string }
  /** Stopped before a render was reserved (no render used). Retryable ones are outages on our side. */
  | { kind: "no_render"; error: string; retryable: boolean }
  /** The image call or saving it failed after a render was reserved: the job is marked failed (one render used). */
  | { kind: "render_error"; error: string }
  /** The render passed review but could not be made the hero: needs a look, never retried. */
  | { kind: "promote_error"; error: string }
  /** Nothing more should be sent in this batch (limits, credits, sign-in, configuration). */
  | { kind: "stop"; error: string };

const RETRYABLE_REASONS = new Set(["photos_unavailable", "check_unavailable"]);

export function classifyReply(status: number, body: RenderReplyBody | null): Reply {
  const b = body ?? {};
  const error = [b.error, b.detail].filter(Boolean).join(" — ") || `HTTP ${status}`;
  if (status === 200 && b.success === true) return { kind: "pass", imageUrl: b.imageUrl ?? null };
  if (status === 429 || status === 402) return { kind: "stop", error };
  if (status === 401 || status === 403) return { kind: "stop", error };
  if (b.escalated === true) return { kind: "escalated", failures: b.failures ?? [] };
  if (b.qcFailed === true) {
    return { kind: "qc_failed", failures: b.failures ?? [], rendersLeft: typeof b.attemptsRemaining === "number" ? b.attemptsRemaining : null };
  }
  if (b.reviewPending === true) return { kind: "waiting", error };
  if (b.paintConflict === true) return { kind: "no_render", error, retryable: false };
  if (b.reason) return { kind: "no_render", error, retryable: RETRYABLE_REASONS.has(b.reason) };
  if (/Service not configured|disabled for this team/i.test(error)) return { kind: "stop", error };
  if (/Could not (promote|save quality review)/i.test(error)) return { kind: "promote_error", error };
  if (status === 409 || status === 400 || status === 404) return { kind: "no_render", error, retryable: false };
  // Identity sheet (502) and studio reference (422) are checked before a render is reserved.
  if (status === 502 || status === 422) return { kind: "no_render", error, retryable: true };
  return { kind: "render_error", error };
}

export type CarOutcome = "pass" | "fail" | "escalated" | "waiting";
export type Next =
  | { step: "done"; outcome: CarOutcome }
  | { step: "render_again" }
  | { step: "retry_after_pause" }
  | { step: "stop_batch" };

/**
 * What to do after a reply, given the renders this car has left (counted from its jobs after the call)
 * and how many no-render retries were already spent on it (at most one: an outage should not loop).
 */
export function nextStep(reply: Reply, rendersLeft: number, noRenderRetries: number): Next {
  switch (reply.kind) {
    case "pass": return { step: "done", outcome: "pass" };
    case "escalated": return { step: "done", outcome: "escalated" };
    case "qc_failed": return rendersLeft > 0 ? { step: "render_again" } : { step: "done", outcome: "escalated" };
    case "render_error": return rendersLeft > 0 ? { step: "render_again" } : { step: "done", outcome: "fail" };
    case "waiting": return { step: "done", outcome: "waiting" };
    case "no_render": return reply.retryable && noRenderRetries < 1 ? { step: "retry_after_pause" } : { step: "done", outcome: "fail" };
    case "promote_error": return { step: "done", outcome: "fail" };
    case "stop": return { step: "stop_batch" };
  }
}

// ---- undo ------------------------------------------------------------------------------------------------------

export interface CarLogEntry {
  type: "car";
  vehicleId: string;
  outcome: CarOutcome | "skipped" | "stopped";
  before?: { imageUrl: string | null; heroPhotoId: string | null };
  after?: { imageUrl: string | null; heroPhotoId: string | null };
  registeredPhotoId?: string | null;
}

export type UndoAction =
  /** Make the photo that was the hero before the run the hero again (its URL goes back on the car); hide the render. */
  | { action: "restore_hero"; vehicleId: string; photoId: string; renderPhotoId: string }
  /** The car had no hero photo row: demote and hide the render, and put the old image URL back on the car. */
  | { action: "restore_image_url"; vehicleId: string; imageUrl: string; renderPhotoId: string }
  /** Remove a hero row the run registered from the listing image (the car's image URL is unchanged). */
  | { action: "delete_registered"; vehicleId: string; photoId: string };

/**
 * Turns a run log into the changes that put every car back as it was, in order. Several runs may be in one
 * log: per car, the first run's "before" is the state to go back to, and every registered row is removed.
 * The render jobs and the render photos stay (they are the function's own trail and count towards the cap).
 */
export function undoPlan(entries: CarLogEntry[]): UndoAction[] {
  const byCar = new Map<string, CarLogEntry[]>();
  for (const e of entries) {
    if (e.type !== "car") continue;
    byCar.set(e.vehicleId, [...(byCar.get(e.vehicleId) ?? []), e]);
  }
  const actions: UndoAction[] = [];
  for (const [vehicleId, runs] of byCar) {
    const first = runs.find((e) => e.before)?.before;
    const promoted = [...runs].reverse().find((e) => e.outcome === "pass" && e.after?.heroPhotoId && e.after.heroPhotoId !== e.before?.heroPhotoId);
    if (promoted && first) {
      const renderPhotoId = promoted.after!.heroPhotoId!;
      if (first.heroPhotoId) actions.push({ action: "restore_hero", vehicleId, photoId: first.heroPhotoId, renderPhotoId });
      else if (first.imageUrl) actions.push({ action: "restore_image_url", vehicleId, imageUrl: first.imageUrl, renderPhotoId });
    }
    for (const e of runs) {
      if (e.registeredPhotoId) actions.push({ action: "delete_registered", vehicleId, photoId: e.registeredPhotoId });
    }
  }
  return actions;
}
