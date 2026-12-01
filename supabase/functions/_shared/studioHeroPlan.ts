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
  /** v2.10: the photo shows a door, the boot or the bonnet open (null when unknown). */
  doorsOpen?: boolean | null;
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
  opts: { mainId?: string; idOf?: (photo: T) => string; heroId?: string | null } = {},
): { main: ClassifiedPhoto<T> | null; extras: ClassifiedPhoto<T>[] } {
  let main: ClassifiedPhoto<T> | null = null;
  if (opts.mainId && opts.idOf) {
    main = classified.find((c) => opts.idOf!(c.photo) === opts.mainId) ?? null;
  } else {
    // v2.9: when photos may show different cars, the operator's car comes first: a photo matching the listed
    // colour, then the current hero photo; only then the best angle (front three-quarter before other views).
    const colourRank = (c: ClassifiedPhoto<T>) => (c.matchesListedColor === true ? 0 : c.matchesListedColor === false ? 2 : 1);
    const heroRank = (c: ClassifiedPhoto<T>) => (opts.heroId && opts.idOf && opts.idOf(c.photo) === opts.heroId ? 0 : 1);
    main = classified
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => MAIN_KINDS.includes(c.kind))
      .sort((a, b) =>
        colourRank(a.c) - colourRank(b.c) ||
        heroRank(a.c) - heroRank(b.c) ||
        MAIN_KINDS.indexOf(a.c.kind) - MAIN_KINDS.indexOf(b.c.kind) ||
        a.i - b.i
      )[0]?.c ?? null;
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

export type SourceFailure = "no_photos" | "photos_unavailable" | "check_unavailable" | "no_exterior" | "different_cars";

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
    case "different_cars":
      return { status: 409, body: { success: false, reason, error: "This car's photos show more than one car. Set its hero photo in Photos (or its colour in Details) so we render the right one, then render again. Nothing was rendered and no render was used." } };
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

// ---- v2.7: label every image, and keep only photos of the same car -------------------------------------------

/** One label per render input, in order: main photo, extra photos of the same car, then the studio style image. */
export function renderImageLabels(extraCount: number): string[] {
  const labels = ["IMAGE 1 — MAIN SOURCE PHOTO of the exact car to render. Use it for the car only; its background, lighting and camera angle are not part of the result."];
  for (let i = 0; i < extraCount; i++) {
    labels.push(`IMAGE ${i + 2} — EXTRA PHOTO of the same car, for details (wheels, badges, trim). Ignore its background.`);
  }
  labels.push(`IMAGE ${extraCount + 2} — STUDIO STYLE REFERENCE. Copy only the room, floor, light and car size from it; its car is a different vehicle.`);
  return labels;
}

/** One label per review input, in order: source photos of the real car, the render, then the studio style image. */
export function reviewImageLabels(sourceCount: number): string[] {
  const labels: string[] = [];
  for (let i = 0; i < sourceCount; i++) {
    labels.push(`IMAGE ${i + 1} — SOURCE PHOTO ${i + 1} of the real car: evidence for the car's details only. Its surroundings are NOT the studio being reviewed.`);
  }
  labels.push(`IMAGE ${sourceCount + 1} — RENDER TO REVIEW: every studio, lighting, floor, framing and direction check is about this image only.`);
  labels.push(`IMAGE ${sourceCount + 2} — STUDIO STYLE REFERENCE: the target room. Its car is a different vehicle.`);
  return labels;
}

/** Chat-completions content with each label as a text part right before its image. */
export function labelledParts(
  labels: string[],
  urls: string[],
): Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }> {
  return urls.flatMap((url, i) => [
    { type: "text" as const, text: labels[i] ?? `IMAGE ${i + 1}` },
    { type: "image_url" as const, image_url: { url } },
  ]);
}

/** Asks whether each extra photo shows the same individual car as PHOTO 1 (the main photo). */
export const SAME_CAR_PROMPT = `PHOTO 1 is the main photo of one specific car. For each other photo, decide whether it shows the SAME individual car: the same paint colour and finish, the same body style (coupe, convertible, sedan, SUV), the same roof and the same wheel design. A different colour, or a convertible where PHOTO 1 is a coupe, is a different car even if the model is the same. Close-ups count as the same car when nothing visible contradicts PHOTO 1.
Respond ONLY with JSON: {"same_car": [true|false for PHOTO 2, PHOTO 3, ... in order]}`;

/**
 * The extra photos the same-car check confirmed. A missing, short or malformed answer keeps none, so the render
 * falls back to the main photo alone (which works) rather than mixing two different cars.
 */
export function keepSameCar<T>(extras: T[], answer: unknown): T[] {
  const same = (answer as { same_car?: unknown } | null)?.same_car;
  if (!Array.isArray(same) || same.length !== extras.length || same.some((x) => typeof x !== "boolean")) return [];
  return extras.filter((_, i) => same[i] === true);
}

// ---- v2.9 ----------------------------------------------------------------------------------------------------

/**
 * True when the same-car check dropped photos of a different car and nothing says the main photo is the
 * operator's car (it neither matches the listed colour nor is their hero photo). The render then stops and asks.
 */
export function differentCarsUnresolved<T>(
  main: ClassifiedPhoto<T>,
  droppedCount: number,
  opts: { idOf?: (photo: T) => string; heroId?: string | null } = {},
): boolean {
  if (droppedCount === 0) return false;
  if (main.matchesListedColor === true) return false;
  if (opts.heroId && opts.idOf && opts.idOf(main.photo) === opts.heroId) return false;
  return true;
}

/** Prompt paragraph naming the listed paint colour, so coloured light in a photo can't shift the paint. */
export function listedPaintNote(listedColor: string | null | undefined): string | null {
  const color = (listedColor ?? "").trim();
  if (!color) return null;
  return `LISTED PAINT COLOUR: ${color}. Photos taken under coloured or warm light can shift how the paint looks. Render the paint as it would look under neutral white light, within the ${color} colour family, matching its finish (gloss, matte, metallic) from the photos.`;
}

/**
 * How many extra photos are clearly a different car: full exterior views (front three-quarter or other) that a
 * valid same-car answer marks false. Close-ups, rear shots, collages and unclear answers are not evidence of a
 * different car (the check is unsure about them), so they never trigger the "more than one car" stop.
 */
export function differentCarCount<T>(extras: ClassifiedPhoto<T>[], answer: unknown): number {
  const same = (answer as { same_car?: unknown } | null)?.same_car;
  if (!Array.isArray(same) || same.length !== extras.length || same.some((v) => typeof v !== "boolean")) return 0;
  return extras.filter((c, i) => same[i] === false && MAIN_KINDS.includes(c.kind)).length;
}

// ---- v2.10 ---------------------------------------------------------------------------------------------------

/** Explicit instruction when the main photo shows a door, boot or bonnet open (the closed-car rule alone was ignored). */
export function closedCarNote<T>(main: ClassifiedPhoto<T>): string | null {
  if (main.doorsOpen !== true) return null;
  return "DOORS OPEN IN THE PHOTO: the main photo shows a door, the boot or the bonnet open. In the render every door, the boot and the bonnet are closed and flush with the body, with their shut lines visible as on a parked car. Do not copy the open position, even for scissor, butterfly or gull-wing doors.";
}
