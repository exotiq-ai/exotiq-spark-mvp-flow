export const REVIEW_ITEMS = ['direction', 'wheels', 'bumper_materials', 'badges', 'paint', 'roof', 'closed', 'framing', 'wall', 'lighting', 'reflection'] as const;
const failures = new Set(['doors_open', 'wrong_wheels', 'detail_mismatch', 'paint_mismatch', 'wrong_direction', 'wrong_backdrop', 'wrong_lighting', 'wrong_floor', 'wrong_orientation', 'wrong_framing']);

/** Share of the frame width the car may fill (the recipe asks for 75-80%; v2.11 accepts 68-90). */
export const CAR_WIDTH_RANGE = [68, 90] as const;

/**
 * v2.11: checks a renter would not notice in the listing photo. A failed polish check is noted, never blocks:
 * production rejected good renders of dark and matte cars for a faint floor reflection or a slightly different mesh.
 */
export const POLISH_ITEMS = ['reflection', 'bumper_materials'] as const;
/**
 * Failure codes that describe polish when every blocking check passed: a floor issue always, a detail mismatch
 * only when the bumper-material check is what failed (any other mismatched car detail blocks, e.g. invented red calipers).
 */
function polishCodes(checks: Record<string, unknown>): Set<string> {
  return new Set(['wrong_floor', ...(checks.bumper_materials === false ? ['detail_mismatch'] : [])]);
}
/** Minimum scores for a pass. */
export const MIN_FIDELITY = 8;
export const MIN_STUDIO = 6;

export function validateStudioReview(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.pass !== 'boolean' || typeof v.fidelity !== 'number' || typeof v.studio !== 'number' || !Number.isFinite(v.fidelity) || !Number.isFinite(v.studio) || v.fidelity < 0 || v.fidelity > 10 || v.studio < 0 || v.studio > 10 || !Array.isArray(v.failures) || v.failures.some((f) => typeof f !== 'string' || !failures.has(f)) || typeof v.notes !== 'string') return null;
  const checks = v.checks;
  if (!checks || typeof checks !== 'object') return null;
  const c = checks as Record<string, unknown>;
  if (REVIEW_ITEMS.some((item) => typeof c[item] !== 'boolean')) return null;
  // v2.5: the reviewer measures how much of the frame width the car fills; outside the range fails framing.
  const width = v.car_width_percent;
  if (width !== undefined && (typeof width !== 'number' || !Number.isFinite(width) || width < 0 || width > 100)) return null;
  let failed = v.failures as string[];
  let checksOut: Record<string, unknown> = c;
  if (typeof width === 'number' && (width < CAR_WIDTH_RANGE[0] || width > CAR_WIDTH_RANGE[1])) {
    checksOut = { ...c, framing: false };
    if (!failed.includes('wrong_framing')) failed = [...failed, 'wrong_framing'];
  }
  // v2.10: an open door, boot or bonnet always carries its own failure code, so the retry gets the doors correction.
  if (checksOut.closed === false && !failed.includes('doors_open')) failed = [...failed, 'doors_open'];
  // v2.11: blocking checks and scores decide; polish checks are only recorded.
  const blockingPassed = REVIEW_ITEMS.every((item) => (POLISH_ITEMS as readonly string[]).includes(item) || checksOut[item] === true);
  const polish = POLISH_ITEMS.filter((item) => checksOut[item] === false);
  const polishOnly = polishCodes(checksOut);
  const hardFailures = blockingPassed ? failed.filter((f) => !polishOnly.has(f)) : failed;
  const pass = v.fidelity >= MIN_FIDELITY && v.studio >= MIN_STUDIO && blockingPassed && hardFailures.length === 0;
  // A pass carries no failure codes: promotion refuses a job with failure reasons on it.
  return { pass, fidelity: v.fidelity, studio: v.studio, failures: pass ? [] : failed, polish: [...polish], notes: v.notes, checks: checksOut, ...(typeof width === 'number' ? { car_width_percent: width } : {}) };
}

export function mergeIdentity(base: Record<string, unknown>, overrides: Record<string, unknown>): Record<string, unknown> {
  const result = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) continue;
    if (value && typeof value === 'object' && !Array.isArray(value) && result[key] && typeof result[key] === 'object' && !Array.isArray(result[key])) {
      result[key] = mergeIdentity(result[key] as Record<string, unknown>, value as Record<string, unknown>);
    } else result[key] = value;
  }
  return result;
}

export async function identityRevision(inputs: unknown): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(inputs)));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}