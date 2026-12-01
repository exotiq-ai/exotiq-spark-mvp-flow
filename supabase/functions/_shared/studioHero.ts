// Studio Hero — versioned master prompt + QC checklist.
// Single source of truth for the ARK-style studio render pipeline.
// Bump STUDIO_HERO_PROMPT_VERSION whenever the prompt or checklist changes.

export const STUDIO_HERO_PROMPT_VERSION = "v1.5";

// Fixed ARK studio style anchor sent with every render (environment only).
// The file lives in this project's own public vehicle-photos bucket, so the host comes from SUPABASE_URL.
export const STUDIO_HERO_STYLE_REFERENCE_URL =
  `${(Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "")}/storage/v1/object/public/vehicle-photos/_studio-reference%2Fark-studio-reference-v1.jpg`;

export const STUDIO_HERO_MASTER_PROMPT = `Create a photorealistic premium automotive studio photograph of the EXACT vehicle in the FIRST image. The SECOND image is the fixed ARK studio STYLE REFERENCE: copy only its room, backdrop, floor, lighting, exposure and mood. Never copy the reference vehicle, its color, shape, wheels or position. Every output must look photographed in this same studio on the same day. Vehicle paint must NEVER tint the studio.

STUDIO: the same dark, low-key ARK studio room as the style reference: a deep charcoal-black back wall and side walls meeting in soft, barely visible corners, with a very faint, softly lit stone/masonry texture that fades into near-black at the top and edges. A gentle, broad lift of light on the wall behind the car only. Keep it moody, premium and consistent. No bright gray or white cyclorama, no red, warm, blue or any colored glow on the walls or floor (the room stays neutral), no colored light, windows, doors, signage, visible ceiling, light fixtures or overhead lightbox. Do not reproduce the source photo's surroundings.

LIGHTING: large soft overhead key light and gentle side fill, out of frame, sculpting the car against the dark room. Long smooth highlights along the hood, roof and shoulder line; the grille, front bumper, wheels and side profile stay clearly readable. The car is the brightest subject; the studio stays dark. Natural contrast, no hard glare, blown highlights, theatrical spotlight cone or visible/reflected lighting rig.

FLOOR: dark charcoal smooth concrete like the style reference, softly lit around and in front of the car and falling off to near-black toward the edges. A subtle, soft low-opacity sheen/reflection beneath the lower body and wheels, with realistic soft contact shadows under the tires. No mirror duplicate, wet floor or bright floor patch.

COMPOSITION: true 45-degree front driver-side three-quarter view from knee height. The front of the car points toward the LEFT edge of the frame. Wheels turned slightly toward camera without changing their design. Landscape orientation. The complete car fills 75-80% of frame width, centered lower-middle, with generous clear padding above and on both sides. Keep the entire front bumper, splitter, mirrors, roof and every tire inside the frame; leave floor visible below the tires and their reflection. No crop, collage, text, watermark or added graphics.

VEHICLE FIDELITY — highest priority: preserve exact body proportions, wheels and spoke design, badges and lettering, grille, body kit and aerodynamic parts, paint color and finish, brake calipers, glass and interior. Preserve the source's actual convertible roof state. Do not invent, replace, simplify or restyle vehicle details to achieve the camera angle. Studio consistency must come from the environment and lighting, never from altering the car.`;

// Appended to the master prompt when a QC check fails, keyed by failure code.
export const STUDIO_HERO_CORRECTIONS: Record<string, string> = {
  wrong_direction:
    "CRITICAL: the front of the car MUST point toward the LEFT edge of the frame. Mirror the composition horizontally if needed.",
  wrong_backdrop:
    "CRITICAL: match the STYLE REFERENCE studio exactly: dark charcoal-black room with very faint masonry texture, dark concrete floor, car brightest subject. No light gray/white backdrop, color casts, visible ceiling, light fixtures, lightbox, windows, garage doors or outdoor elements.",
  wrong_lighting:
    "CRITICAL: replace theatrical spotlight lighting with broad, large-source diffused illumination and balanced soft side fill. Keep gentle long highlights and readable body details. No spotlight pool, bright halo, hard-edged glare, heavy vignette, clipped highlights or visible/reflected lighting rigs.",
  wrong_floor:
    "CRITICAL: use a polished neutral charcoal studio floor with a visible but subtle, softly blurred low-opacity reflection beneath the lower body, wheels and sills, plus soft tire contact shadows. Not a matte floor, sharp mirror duplicate, wet floor or bright spotlight patch.",
  wrong_orientation:
    "CRITICAL: output must be landscape orientation (wider than tall), with the full car visible and generous padding on all sides.",
  wrong_framing:
    "CRITICAL: the car must fill 75-80% of the frame width, centered lower-middle, fully visible with padding around it. If the last render showed the car small in a large room, move the camera closer: the car is the same size in the frame as the car in the style reference.",
  detail_mismatch:
    "CRITICAL: preserve the exact wheels, badges, grille, body kit, paint color, calipers and interior from the source photo. Do not invent or restyle any vehicle detail.",
  paint_mismatch:
    "CRITICAL: the exterior paint color must exactly match the car's body paint in the SOURCE photo. Do not take color from the interior, upholstery, trim or surroundings.",
};

// Pre-render source check (no attempt consumed). Rejects interior/detail/rear shots.
export const STUDIO_HERO_SOURCE_CLASSIFIER = `Classify this vehicle photo for use as a studio hero render source. Respond ONLY with JSON:
{"kind": "exterior_front_quarter"|"exterior_other"|"interior"|"detail"|"rear"|"collage"|"other", "facing": "left"|"right"|null, "paint": "the car's exterior body paint color in one or two words, or null", "matches_listed_color": true|false|null, "doors_open": true|false|null}
- exterior_front_quarter: the whole (or nearly whole) car exterior is visible from a front three-quarter angle, front and one side both in view, facing either direction, even if not exactly 45 degrees. A busy background or a slightly cropped bumper still counts.
- exterior_other: the whole (or nearly whole) car exterior is visible from straight in front or from the side (not mainly the rear).
- interior: seats, dashboard or cabin. detail: close-up of wheels, badges or parts. rear: mainly the back of the car. collage: two or more separate photos combined into one image (stacked, side by side or in a grid), even when each part shows the whole car; a screenshot with app or website text also counts.
- facing: which edge of the frame the FRONT of the car points toward, or null.
- doors_open: true if any door, the boot/trunk or the bonnet/hood is open; null if you can't tell.
- matches_listed_color: whether the exterior paint is the same color family as the listed color; null if no listed color or no exterior visible. Ignore interior/upholstery color.`;

export const STUDIO_HERO_QC_CHECKLIST = `You are an automotive photography QC reviewer. Compare the RENDERED image against the SOURCE photo for vehicle fidelity; assess the rendered environment against the fixed ARK STYLE REFERENCE and the standard below, NOT against the source environment. Answer in JSON only. A broad subtle charcoal tonal transition is acceptable; a concentrated spotlight halo is not. Judge obvious visual defects, not tiny pixel differences.

Check each item:
1. direction: front of the car points toward the LEFT edge of the frame (45-degree front three-quarter view).
2. backdrop: the same dark low-key ARK studio as the STYLE REFERENCE (third image): deep charcoal-black walls with at most a very faint masonry texture, dark concrete floor. FAIL for a light gray or white backdrop, a clearly different room, color casts, windows, garage doors, outdoor scenery, visible ceiling or visible light fixtures/lightbox.
3. orientation: landscape (wider than tall).
4. framing: car fully visible, roughly centered, approximately 75-80% of frame width with padding. FAIL if any bumper, splitter, mirror, roof or tire is cut off, or the car is tiny. Floor and reflection must have space below the tires.
5. fidelity: the car is recognizably the same vehicle with the same paint color, wheel design, and body kit as the SOURCE. FAIL only for obvious changes: different paint color, clearly different wheel design, extra wheels, warped badges, or invented body panels. Minor lighting/reflection differences are fine.
6. lighting: broad soft studio illumination with balanced fill and smooth highlights. FAIL for a conspicuous spotlight cone/pool, strong halo, heavy vignette, hard glare, large blown highlights, or a recognizable lightbox/lighting rig reflected in the car. Natural paint-dependent highlight differences are fine.
7. floor: dark charcoal concrete with a subtle soft sheen beneath the car and realistic tire contact shadows. FAIL for a light/bright floor, sharp mirror duplicate, wet-floor appearance or a bright localized floor pool.
8. roof state: the rendered convertible roof must match the SOURCE's open or closed state; an obvious change is detail_mismatch.

9. paint: the rendered exterior paint color matches the SOURCE car's exterior paint (ignore interior color). An obvious color change is paint_mismatch.

Use wrong_lighting for lighting defects and wrong_floor for floor/reflection defects. pass must be false whenever any checklist item fails, with every failed item's code included.
Respond ONLY with JSON: {"pass": boolean, "failures": ["wrong_direction"|"wrong_backdrop"|"wrong_orientation"|"wrong_framing"|"detail_mismatch"|"wrong_lighting"|"wrong_floor"|"paint_mismatch"], "notes": "one short sentence"}`;

export const STUDIO_HERO_MAX_ATTEMPTS = 3;
export const STUDIO_HERO_ESCALATION_EMAIL = "hello@exotiq.ai";
