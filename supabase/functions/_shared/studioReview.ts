export const REVIEW_ITEMS = ['direction', 'wheels', 'bumper_materials', 'badges', 'paint', 'roof', 'closed', 'framing', 'wall', 'lighting', 'reflection'] as const;
const failures = new Set(['doors_open', 'wrong_wheels', 'detail_mismatch', 'paint_mismatch', 'wrong_direction', 'wrong_backdrop', 'wrong_lighting', 'wrong_floor', 'wrong_orientation', 'wrong_framing']);

/** Share of the frame width the car may fill (the recipe asks for 75-80%). */
export const CAR_WIDTH_RANGE = [70, 85] as const;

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
  const allPassed = REVIEW_ITEMS.every((item) => checksOut[item] === true);
  return { pass: v.pass && v.fidelity >= 8 && v.studio >= 7 && failed.length === 0 && allPassed, fidelity: v.fidelity, studio: v.studio, failures: failed, notes: v.notes, checks: checksOut, ...(typeof width === 'number' ? { car_width_percent: width } : {}) };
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