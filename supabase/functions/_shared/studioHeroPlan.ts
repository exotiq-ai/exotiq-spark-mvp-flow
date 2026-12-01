// Studio Hero — pure planning helpers for the live render (render-studio-hero).
// No Deno globals and no network here, so the app's vitest suite can test them (src/test/studioHeroPlan.test.ts).

export type StudioPipeline = "v1" | "v2";

// STUDIO_HERO_PIPELINE=v1 switches the live render back to the single-photo v1.5 prompt without a redeploy.
// Anything else (including unset) runs v2: identity sheet + several reference photos + locked recipe + scored review.
export function studioPipeline(value: string | null | undefined): StudioPipeline {
  return (value ?? "").trim().toLowerCase() === "v1" ? "v1" : "v2";
}

export interface ClassifiedPhoto<T> {
  photo: T;
  kind: string;
  facing: string | null;
  paint: string | null;
  matchesListedColor: boolean | null;
}

// Kinds that may be the main source (the car the render is built from).
const MAIN_KINDS = ["exterior_front_quarter", "exterior_other"];
// Kinds that may add detail (wheels, badges, kit) as extra references.
const EXTRA_KINDS = ["exterior_front_quarter", "exterior_other", "rear", "detail"];

export const MAX_REFERENCE_PHOTOS = 4;

/**
 * Picks the main source and up to three extra references from classified photos (given best-first).
 * The main source is a front three-quarter view when there is one, else another full exterior view,
 * never a rear, detail, interior or collage. `mainId` lets Exotiq support choose the main photo.
 */
export function pickRenderReferences<T>(
  classified: ClassifiedPhoto<T>[],
  opts: { mainId?: string; idOf?: (photo: T) => string } = {},
): { main: ClassifiedPhoto<T> | null; extras: ClassifiedPhoto<T>[] } {
  let main: ClassifiedPhoto<T> | null = null;
  if (opts.mainId && opts.idOf) {
    main = classified.find((c) => opts.idOf!(c.photo) === opts.mainId) ?? null;
  } else {
    main = classified.find((c) => c.kind === MAIN_KINDS[0]) ??
      classified.find((c) => c.kind === MAIN_KINDS[1]) ??
      null;
  }
  if (!main) return { main: null, extras: [] };
  const extras = classified
    .filter((c) => c !== main && EXTRA_KINDS.includes(c.kind))
    .slice(0, MAX_REFERENCE_PHOTOS - 1);
  return { main, extras };
}

/**
 * How the reference photos are used (same split the benchmark validated):
 * the render gets the main photo plus at most two extras (the studio style image goes last),
 * the identity sheet and the review see up to three.
 */
export function renderReferenceSplit<T>(refs: T[]): { source: T; extras: T[]; review: T[] } {
  return { source: refs[0], extras: refs.slice(1, 3), review: refs.slice(0, 3) };
}

/** One correction paragraph per earlier failure code, looked up in order in the given dictionaries; no repeats. */
export function correctionsFor(codes: Iterable<string>, ...dictionaries: Record<string, string>[]): string[] {
  const out: string[] = [];
  for (const code of new Set(codes)) {
    const text = dictionaries.find((d) => Object.prototype.hasOwnProperty.call(d, code))?.[code];
    if (text && !out.includes(text)) out.push(text);
  }
  return out;
}

/**
 * True for a photo of the actual car that can feed a studio render: never a studio render, never an
 * AI-invented image (the retired text-to-image hero saved these as front-quarter shots with a 95 score),
 * never an interior shot.
 */
export function isRealVehiclePhoto(p: {
  url?: string | null;
  source?: string | null;
  photo_type?: string | null;
  original_filename?: string | null;
}): boolean {
  if (!p.url) return false;
  if (["studio_render", "ai_generated", "generated"].includes(p.source ?? "")) return false;
  if (/studio-hero|ai-hero|generated/i.test(p.original_filename ?? "")) return false;
  return p.photo_type !== "interior";
}

/** Minimum shape of an identity sheet before a render may rely on it (same check as the benchmark). */
export function isValidIdentitySheet(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return Boolean(v.wheels) && Boolean(v.paint) && Array.isArray(v.evidence);
}

export type SourceFailure = "no_photos" | "photos_unavailable" | "check_unavailable" | "no_exterior";

/**
 * Why no main photo could be chosen before any classification result exists, or null to carry on.
 * Loading and checking failures are ours, not the operator's: they must never read as "add a photo".
 */
export function sourceCheckFailure(counts: { candidates: number; loaded: number; classified: number }): SourceFailure | null {
  if (counts.candidates === 0) return "no_photos";
  if (counts.loaded === 0) return "photos_unavailable";
  if (counts.classified === 0) return "check_unavailable";
  return null;
}

const RETRY = "Nothing was rendered and no render was used — try again shortly.";

/** The response for each reason a render cannot start. Only a car that truly lacks a usable photo is asked for one. */
export function sourceFailureResponse(reason: SourceFailure): {
  status: number;
  body: { success: false; error: string; reason: SourceFailure; needsSourcePhoto?: true };
} {
  switch (reason) {
    case "no_photos":
      return { status: 400, body: { success: false, reason, needsSourcePhoto: true, error: "Add a photo of the outside of the car first. Any angle that shows the front or side works; a front three-quarter view works best." } };
    case "no_exterior":
      return { status: 400, body: { success: false, reason, needsSourcePhoto: true, error: "None of this car's photos shows the whole car from the front or side. Add one (any angle from the front or side works), then render again." } };
    case "photos_unavailable":
      return { status: 502, body: { success: false, reason, error: `This car's photos could not be loaded. ${RETRY}` } };
    case "check_unavailable":
      return { status: 503, body: { success: false, reason, error: `The photo check is unavailable right now. ${RETRY}` } };
  }
}

/**
 * Extra prompt paragraph when the main photo is not already the final composition (a left-facing front
 * three-quarter). The car is rebuilt at the locked angle from all references; nothing no photo shows is invented.
 */
export function sourceViewNote(main: { kind: string; facing: string | null }): string | null {
  if (main.kind === "exterior_front_quarter" && main.facing === "left") return null;
  const seen = main.kind === "exterior_front_quarter"
    ? (main.facing === "right" ? "from a front three-quarter angle with its front pointing RIGHT" : "from a front three-quarter angle")
    : main.kind === "exterior_other"
    ? "from the front or side rather than a three-quarter angle"
    : main.kind === "rear"
    ? "mainly from the rear"
    : "from a different angle";
  return `SOURCE VIEWPOINT: the FIRST image shows the car ${seen}, not the final composition. Treat it as evidence of the car's design, not as the camera position. Rebuild the same car at the locked true 45-degree front driver-side three-quarter view described above, using every reference photo and the identity sheet; badges and lettering must read correctly, so never produce a mirror image of the photo. Any surface no photo shows must follow the car's visible design and the identity sheet, kept plain and consistent; never add vents, badges, trim, colors or parts that no photo shows. The photo's location, lighting, reflections and lens distortion belong to where it was taken, not to the car: replace them with the studio.`;
}

// Where the car sits in the fixed ARK style image (ark-studio-reference-v1.jpg), as fractions of its size.
const STYLE_REFERENCE_CAR_BOX = { left: 0.22, right: 0.75, top: 0.30, bottom: 0.87 };
const TARGET_CAR_WIDTH = 0.78;

/**
 * Crop box for the style image so its car fills ~78% of the width in a 3:2 frame. Image models copy the
 * reference's car size and its ceiling edge whatever the prompt says; this crop removes both.
 */
export function styleReferenceCrop(width: number, height: number): { x: number; y: number; w: number; h: number } {
  const car = STYLE_REFERENCE_CAR_BOX;
  let w = Math.round(((car.right - car.left) * width) / TARGET_CAR_WIDTH);
  let h = Math.round(w / 1.5);
  if (h > height) { h = height; w = Math.round(h * 1.5); }
  const centerX = ((car.left + car.right) / 2) * width;
  const x = Math.min(Math.max(0, Math.round(centerX - w / 2)), width - w);
  // Keep floor below the tyres: the car's bottom sits ~12% above the crop's bottom edge.
  const bottom = Math.min(height, Math.round(car.bottom * height + 0.12 * h));
  const y = Math.max(0, bottom - h);
  return { x, y, w, h };
}
