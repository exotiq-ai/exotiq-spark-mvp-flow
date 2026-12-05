// Studio Hero v2 — two-stage pipeline: Vehicle Identity Sheet + Locked Studio Recipe.
// Bump STUDIO_RECIPE_VERSION on any change; a version only goes live after
// benchmarking at least as well as the current one (studio-hero-benchmark).
import { STUDIO_HERO_MASTER_PROMPT } from "./studioHero.ts";

export const STUDIO_RECIPE_VERSION = "v2.11";

export const IDENTITY_SHEET_PROMPT = `You are an automotive expert cataloguing ONE specific vehicle from several photos of it. Describe only what is visible; use null when unsure. Ignore surroundings and interior color when describing exterior paint. Respond ONLY with JSON:
{
 "make": string, "model": string, "trim_or_package": string|null,
 "body_style": string, "roof_state": "closed"|"open"|"fixed"|null,
 "paint": {"color": string, "finish": "gloss"|"matte"|"satin"|"metallic"|"pearl"|null, "accents": string|null},
 "wheels": {"spoke_count": number|null, "perimeter_opening_count": number|null, "face_geometry": string, "style": string, "finish": string, "center_caps": string|null, "tire_sidewall": string|null},
 "brake_calipers": string|null,
 "badges_and_lettering": [string],
 "grille": string, "headlights": string, "mirrors": string,
 "body_kit_and_aero": [string],
 "window_tint": string|null,
 "distinctive_features": [string],
 "evidence": [{"detail": string, "source_image_numbers": [number], "confidence": "high"|"medium"|"low", "observation": string}]
 }
For wheels, distinguish a solid disc/dish from a spoke wheel: a solid dish has spoke_count null, not an opening count masquerading as spokes. Count only visible openings; use null rather than guessing hidden geometry. Describe the broad face, perimeter openings, center cap and finish precisely. Record material and finish separately for grille slats, lower bumper mesh and surrounds. Cite source image numbers and uncertainty for wheels, bumper materials, badges, paint and roof. Do not infer a standard factory detail from the vehicle model.`;

export function identitySheetToText(sheet: Record<string, unknown>): string {
  return `VEHICLE IDENTITY SHEET (ground truth — every item must appear exactly as described):\n${JSON.stringify(sheet, null, 1)}`;
}

// Locked camera/lighting recipe appended to the v1.5 master studio prompt.
export const LOCKED_RECIPE = `LOCKED CAMERA RECIPE (identical for every vehicle): full-frame camera, 50mm lens equivalent, f/8, camera at knee height (about 60cm), positioned at the front driver-side corner so the car is seen at a true 45-degree three-quarter angle. Absolute frame layout: front bumper, grille and headlights in the LEFT third; rear body recedes toward the RIGHT third. Car travels right to left. Reconstruct this viewpoint from the references; do not retain a right-facing source composition or mirror badges and lettering. Frame slightly downward with the ceiling entirely outside the picture. CAR SIZE: the car is the same size in the frame as the car in the style reference: from the front bumper to the rear-most point it spans 75-80% of the frame width, with even padding left and right and floor visible below the tires and reflection. Never zoom out to show more of the room. 3:2 landscape.
LOCKED LIGHT RECIPE: broad, even, soft off-camera illumination and balanced side fill. No ceiling, light panels, softboxes, strips or fixtures anywhere in frame or reflected as rectangles in the paint. The upper 20% is unobstructed near-black wall, not a ceiling or a lighting rig. No ceiling edge or room corner lines at the top: the wall simply fades to near-black toward the top. Wall texture is a very faint, low-contrast block pattern that is barely visible, never a prominent brick wall. Where the back wall meets the floor there is at most a soft, low-contrast transition, no hard bright line. Same neutral exposure every time. No spotlight pool, halo or colored glow. The dark smooth concrete floor has a soft, low-opacity reflection beneath the wheels and lower body, not a sharp mirror image.
CLOSED CAR: every door, the boot/trunk and the bonnet/hood are closed and flush, whatever the photos show; nobody is in or near the car. Keep the roof exactly as in the main photo (a convertible stays open or closed as photographed).
BRAKE CALIPERS: copy the calipers' colour exactly from the photos and the identity sheet. If no photo shows them clearly, render them dark grey or black and mostly hidden behind the spokes; never paint them red, yellow or another accent colour on your own.
UNKNOWN DETAILS: any detail the identity sheet gives as null, or that no photo shows clearly (for example brake calipers behind the wheels), is rendered plain and dark or body-coloured: never a bright accent colour, extra chrome, a badge or a part that no photo shows.
IMAGES: FIRST image = main source photo of the exact car. Any following images before the last = extra reference photos of the SAME car (use them for wheels, badges, kit details). LAST image = fixed studio STYLE REFERENCE (environment only).`;

export function buildV2Prompt(sheet: Record<string, unknown>, corrections: string[] = []): string {
  // Remove conflicting v1 image numbering and lighting language in the benchmark only.
  const master = STUDIO_HERO_MASTER_PROMPT
    .replace("The SECOND image", "The LAST image")
    .replace("large soft overhead key light and gentle side fill, out of frame", "broad soft off-camera illumination and balanced gentle side fill");
  return [master, LOCKED_RECIPE, identitySheetToText(sheet), ...corrections].join("\n\n");
}

export const QC_V2_PROMPT = `You are a careful automotive photography QC reviewer for a rental listing. You get: the VEHICLE IDENTITY SHEET (text), one or more SOURCE photos of the real car, then the RENDER, then the STUDIO STYLE REFERENCE (last image). Each image is preceded by a label naming it. Judge the studio, lighting, floor, framing and direction on the RENDER only; the surroundings in the source photos never count against the render.
Check the RENDER item by item against the identity sheet and source photos: wheel spoke count/style/finish, calipers, badges, grille, headlights, mirrors, body kit/aero, paint color/finish, roof state. Every door, the boot and the bonnet must be closed in the RENDER even if a source photo shows them open (check "closed"; an open one is doors_open). Then check studio match to the style reference (dark charcoal room, faint masonry, dark concrete floor with soft sheen, no colored glow, no visible lights), direction (front points LEFT, 45-degree front three-quarter), landscape, car fully in frame ~75-80% width.
Measure car_width_percent: the car's width from its front-most to its rear-most visible point as a percentage of the frame width (0-100). Framing passes between 68 and 90 with the whole car in frame.
Scores 0-10: fidelity (vehicle matches) and studio (environment/lighting/composition match).
pass = true only if fidelity >= 8, studio >= 6 and every blocking check passes. Blocking checks: direction, wheels, badges, paint, roof, closed, framing, wall, lighting. Polish checks (recorded, never blocking): reflection, bumper_materials.
wall: false ONLY for a different room: a light, white, grey or coloured backdrop, windows, doors, outdoor scenery, a visible ceiling, or a paint colour cast (the car's colour tinting the walls or floor). A visible block or masonry wall is not a failure; it is part of this studio. reflection (polish): note a missing sheen, but a faint or missing reflection under a dark or matte car is not a failure; only a sharp mirror duplicate, a wet look or a bright floor patch is wrong_floor. bumper_materials (polish): compare chrome versus black and mesh versus solid as a buyer would see them; a slightly different mesh pattern is not a failure. Fail lighting only for a visible ceiling plane, ceiling seam, light panel, softbox, strip light or recognizable rig in the frame or reflected in the paint. The soft line where the back wall meets the floor, room corners at the sides and faint block texture in the wall are part of the studio, not ceiling seams. Set a check false only for a problem you can point to in the RENDER at listing size, and name it in notes. Every false blocking check must also have a matching failure code. Scores cannot excuse individual defects. Judge only differences a buyer would notice in the listing photo (about 1600 px wide): ignore tyre-wall lettering, the text inside small badges and any other text too small to read at that size.
Respond ONLY with JSON: {"pass": boolean, "fidelity": number, "studio": number, "car_width_percent": number, "checks": {"direction": boolean, "wheels": boolean, "bumper_materials": boolean, "badges": boolean, "paint": boolean, "roof": boolean, "closed": boolean, "framing": boolean, "wall": boolean, "lighting": boolean, "reflection": boolean}, "failures": ["doors_open"|"wrong_wheels"|"detail_mismatch"|"paint_mismatch"|"wrong_direction"|"wrong_backdrop"|"wrong_lighting"|"wrong_floor"|"wrong_orientation"|"wrong_framing"], "notes": "one short sentence naming the specific mismatched items"}`;

export const V2_CORRECTIONS: Record<string, string> = {
  doors_open: "CRITICAL: the last render showed a door, the boot or the bonnet open. Every door, the boot and the bonnet must be closed and flush with the body, with shut lines visible as on a parked car, even for scissor, butterfly or gull-wing doors.",
  wrong_direction: "CRITICAL: the front of the car must point toward the LEFT edge of the frame. Rebuild the car from the front driver-side corner viewpoint in the LOCKED CAMERA RECIPE. Never mirror or flip the image: badges, lettering and plates must read correctly.",
  wrong_wheels: "CRITICAL: the wheels must exactly match the identity sheet and extra reference photos — same spoke count, spoke shape, finish and center caps. Do not redesign the wheels.",
};

// Image models eligible for benchmarking (chat-completions image output).
export const BENCHMARK_MODELS = [
  "google/gemini-2.5-flash-image",
  "google/gemini-3-pro-image",
];
