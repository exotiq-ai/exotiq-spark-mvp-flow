import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { REVIEW_ITEMS, validateStudioReview } from '../../supabase/functions/_shared/studioReview.ts';

const allTrue = Object.fromEntries(REVIEW_ITEMS.map((item) => [item, true]));
const review = (extra: Record<string, unknown> = {}) => ({
  pass: true, fidelity: 9, studio: 8, checks: { ...allTrue }, failures: [], notes: 'ok', ...extra,
});

describe('validateStudioReview framing (v2.5)', () => {
  it('passes a car that fills 75-80% of the frame width', () => {
    expect(validateStudioReview(review({ car_width_percent: 78 }))?.pass).toBe(true);
  });

  it('fails a car that is too small, even when the reviewer said pass', () => {
    const r = validateStudioReview(review({ car_width_percent: 60 }))!;
    expect(r.pass).toBe(false);
    expect(r.checks.framing).toBe(false);
    expect(r.failures).toContain('wrong_framing');
  });

  it('fails a car that is cropped too tight', () => {
    const r = validateStudioReview(review({ car_width_percent: 93 }))!;
    expect(r.pass).toBe(false);
    expect(r.failures).toContain('wrong_framing');
  });

  it('does not add wrong_framing twice', () => {
    const r = validateStudioReview(review({ pass: false, car_width_percent: 50, failures: ['wrong_framing'], checks: { ...allTrue, framing: false } }))!;
    expect(r.failures.filter((f) => f === 'wrong_framing')).toHaveLength(1);
  });

  it('keeps reviews without a width measurement working as before', () => {
    expect(validateStudioReview(review())?.pass).toBe(true);
  });

  it('rejects a width that is not a real percentage', () => {
    expect(validateStudioReview(review({ car_width_percent: 'big' }))).toBeNull();
    expect(validateStudioReview(review({ car_width_percent: 140 }))).toBeNull();
  });
});

describe('studio recipe v2.5 text', () => {
  const v2 = readFileSync(resolve(process.cwd(), 'supabase/functions/_shared/studioHeroV2.ts'), 'utf8');

  it('tells the render to match the cropped style image car size and leave out any ceiling edge', () => {
    expect(v2).toMatch(/same size in the frame as the car in the style reference/i);
    expect(v2).toMatch(/never zoom out/i);
    expect(v2).toMatch(/ceiling edge/i);
  });

  it('asks the review to measure the car width and not to call the floor line a ceiling seam', () => {
    expect(v2).toContain('"car_width_percent": number');
    expect(v2).toMatch(/where the back wall meets the floor/i);
  });
});

describe('studio recipe v2.8', () => {
  const v2 = readFileSync(resolve(process.cwd(), 'supabase/functions/_shared/studioHeroV2.ts'), 'utf8');
  const shared = readFileSync(resolve(process.cwd(), 'supabase/functions/_shared/studioHero.ts'), 'utf8');
  const render = readFileSync(resolve(process.cwd(), 'supabase/functions/render-studio-hero/index.ts'), 'utf8');

    it('v2 has its own wrong_direction correction that never mirrors, and v2 corrections win on a retry', () => {
    const block = v2.slice(v2.indexOf('export const V2_CORRECTIONS'));
    expect(block).toMatch(/wrong_direction:/);
    expect(block).toMatch(/Never mirror or flip/i);
    expect(render).toContain('correctionsFor(priorFailures, V2_CORRECTIONS, STUDIO_HERO_CORRECTIONS)');
  });

  it('the photo check calls two stacked or side-by-side photos a collage even when each shows the whole car', () => {
    expect(shared).toMatch(/stacked/);
    expect(shared).toMatch(/even when each part shows the whole car/);
  });

  it('keeps details no photo shows plain and dark, never a bright accent', () => {
    expect(v2).toMatch(/UNKNOWN DETAILS/);
    expect(v2).toMatch(/never a bright accent colou?r/i);
  });

  it('the review fails a room tinted by the paint colour', () => {
    expect(v2).toMatch(/paint colou?r cast/i);
  });
});

describe('studio recipe v2.9', () => {
  const v2 = readFileSync(resolve(process.cwd(), 'supabase/functions/_shared/studioHeroV2.ts'), 'utf8');
  const render = readFileSync(resolve(process.cwd(), 'supabase/functions/render-studio-hero/index.ts'), 'utf8');
  const bench = readFileSync(resolve(process.cwd(), 'supabase/functions/studio-hero-benchmark/index.ts'), 'utf8');

  it('always renders doors, boot and bonnet closed, and the review checks it', () => {
    expect(v2).toMatch(/CLOSED CAR/);
    expect(v2).toContain('"closed": boolean');
    expect(REVIEW_ITEMS).toContain('closed');
    const r = validateStudioReview(review({ checks: { ...allTrue, closed: false } }))!;
    expect(r.pass).toBe(false);
  });

  it('live and benchmark pass the hero photo, the listed paint note and the different-cars stop', () => {
    for (const src of [render, bench]) {
      expect(src).toContain('heroId');
      expect(src).toContain('listedPaintNote(');
      expect(src).toContain('differentCarsUnresolved(');
    }
  });
});

describe('studio recipe v2.10', () => {
  const v2 = readFileSync(resolve(process.cwd(), 'supabase/functions/_shared/studioHeroV2.ts'), 'utf8');
  const shared = readFileSync(resolve(process.cwd(), 'supabase/functions/_shared/studioHero.ts'), 'utf8');
  const render = readFileSync(resolve(process.cwd(), 'supabase/functions/render-studio-hero/index.ts'), 'utf8');
  const bench = readFileSync(resolve(process.cwd(), 'supabase/functions/studio-hero-benchmark/index.ts'), 'utf8');

  it('an open door in the render is its own failure with its own retry correction', () => {
    const r = validateStudioReview(review({ checks: { ...allTrue, closed: false } }))!;
    expect(r.pass).toBe(false);
    expect(r.failures).toContain('doors_open');
    expect(v2.slice(v2.indexOf('export const V2_CORRECTIONS'))).toMatch(/doors_open:/);
    expect(v2).toContain('"doors_open"');
  });

  it('the photo check reports open doors, and live and benchmark use the note', () => {
    expect(shared).toContain('"doors_open": true|false|null');
    for (const src of [render, bench]) expect(src).toContain('closedCarNote(');
  });

  it('the review ignores text too small to read at hero size', () => {
    expect(v2).toMatch(/tyre-wall lettering/);
    expect(v2).toMatch(/too small to read/);
  });
});

describe('calmer review (v2.11): blocking checks decide, polish checks are only noted', () => {
  const v2 = readFileSync(resolve(process.cwd(), 'supabase/functions/_shared/studioHeroV2.ts'), 'utf8');

  it('is version v2.11', () => {
    expect(v2).toContain('STUDIO_RECIPE_VERSION = "v2.11"');
  });

  it('passes a good car whose floor reflection is faint, and records it as polish', () => {
    const r = validateStudioReview(review({ pass: false, studio: 6, checks: { ...allTrue, reflection: false }, failures: ['wrong_floor'] }))!;
    expect(r.pass).toBe(true);
    expect(r.polish).toEqual(['reflection']);
  });

  it('passes when only a small trim material differs', () => {
    expect(validateStudioReview(review({ checks: { ...allTrue, bumper_materials: false }, failures: ['detail_mismatch'] }))!.pass).toBe(true);
  });

  it('still fails an invented car detail that is not a bumper material (red calipers on a car with black ones)', () => {
    expect(validateStudioReview(review({ checks: { ...allTrue }, failures: ['detail_mismatch'] }))!.pass).toBe(false);
  });

  it('still fails what a renter would notice', () => {
    expect(validateStudioReview(review({ checks: { ...allTrue, direction: false }, failures: ['wrong_direction'] }))!.pass).toBe(false);
    expect(validateStudioReview(review({ checks: { ...allTrue, wheels: false }, failures: ['wrong_wheels'] }))!.pass).toBe(false);
    expect(validateStudioReview(review({ checks: { ...allTrue, wall: false }, failures: ['wrong_backdrop'] }))!.pass).toBe(false);
    expect(validateStudioReview(review({ checks: { ...allTrue, paint: false }, failures: ['paint_mismatch'] }))!.pass).toBe(false);
  });

  it('needs studio 6 or more and fidelity 8 or more', () => {
    expect(validateStudioReview(review({ studio: 6 }))!.pass).toBe(true);
    expect(validateStudioReview(review({ studio: 5 }))!.pass).toBe(false);
    expect(validateStudioReview(review({ fidelity: 7 }))!.pass).toBe(false);
  });

  it('accepts a car up to 90% of the width', () => {
    expect(validateStudioReview(review({ car_width_percent: 89 }))!.pass).toBe(true);
    expect(validateStudioReview(review({ car_width_percent: 66 }))!.pass).toBe(false);
  });

  it('tells the reviewer a visible block wall and a faint reflection are not failures', () => {
    expect(v2).toMatch(/A visible block or masonry wall is not a failure/);
    expect(v2).toMatch(/faint or missing reflection.*is not a failure/i);
  });
});

describe('brake calipers (v2.11)', () => {
  const v2 = readFileSync(resolve(process.cwd(), 'supabase/functions/_shared/studioHeroV2.ts'), 'utf8');
  it('copies the caliper colour from the photos and never invents red ones', () => {
    expect(v2).toMatch(/BRAKE CALIPERS/);
    expect(v2).toMatch(/never paint them red/i);
  });
});
