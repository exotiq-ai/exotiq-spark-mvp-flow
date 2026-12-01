import { describe, expect, it } from 'vitest';
import {
  correctionsFor,
  isRealVehiclePhoto,
  isValidIdentitySheet,
  pickRenderReferences,
  renderReferenceSplit,
  sourceCheckFailure,
  sourceFailureResponse,
  sourceViewNote,
  styleReferenceCrop,
  studioPipeline,
  type ClassifiedPhoto,
} from '../../supabase/functions/_shared/studioHeroPlan.ts';

const photo = (id: string, kind: string): ClassifiedPhoto<{ id: string }> => ({
  photo: { id },
  kind,
  facing: 'left',
  paint: 'red',
  matchesListedColor: true,
});

describe('studioPipeline', () => {
  it('runs v2 unless v1 is asked for explicitly', () => {
    expect(studioPipeline(undefined)).toBe('v2');
    expect(studioPipeline('')).toBe('v2');
    expect(studioPipeline('v2')).toBe('v2');
    expect(studioPipeline('nonsense')).toBe('v2');
    expect(studioPipeline('v1')).toBe('v1');
    expect(studioPipeline(' V1 ')).toBe('v1');
  });
});

describe('pickRenderReferences', () => {
  it('uses a front three-quarter photo as the main source even when it is not first', () => {
    const picked = pickRenderReferences([
      photo('side', 'exterior_other'),
      photo('fq', 'exterior_front_quarter'),
      photo('rear', 'rear'),
    ]);
    expect(picked.main?.photo.id).toBe('fq');
    expect(picked.extras.map((p) => p.photo.id)).toEqual(['side', 'rear']);
  });

  it('falls back to another full exterior view for the main source', () => {
    const picked = pickRenderReferences([photo('detail', 'detail'), photo('side', 'exterior_other')]);
    expect(picked.main?.photo.id).toBe('side');
    expect(picked.extras.map((p) => p.photo.id)).toEqual(['detail']);
  });

  it('never uses a rear, detail, interior or collage photo as the main source', () => {
    const picked = pickRenderReferences([
      photo('rear', 'rear'),
      photo('detail', 'detail'),
      photo('cabin', 'interior'),
      photo('grid', 'collage'),
    ]);
    expect(picked.main).toBeNull();
    expect(picked.extras).toEqual([]);
  });

  it('keeps interior, collage and unknown photos out of the references', () => {
    const picked = pickRenderReferences([
      photo('fq', 'exterior_front_quarter'),
      photo('cabin', 'interior'),
      photo('grid', 'collage'),
      photo('odd', 'other'),
      photo('wheel', 'detail'),
    ]);
    expect(picked.extras.map((p) => p.photo.id)).toEqual(['wheel']);
  });

  it('caps the set at four photos, main included', () => {
    const picked = pickRenderReferences([
      photo('fq', 'exterior_front_quarter'),
      photo('a', 'exterior_other'),
      photo('b', 'rear'),
      photo('c', 'detail'),
      photo('d', 'detail'),
    ]);
    expect([picked.main, ...picked.extras].map((p) => p?.photo.id)).toEqual(['fq', 'a', 'b', 'c']);
  });

  it('honours a main photo chosen by Exotiq support', () => {
    const picked = pickRenderReferences(
      [photo('fq', 'exterior_front_quarter'), photo('side', 'exterior_other')],
      { mainId: 'side', idOf: (p) => p.id },
    );
    expect(picked.main?.photo.id).toBe('side');
    expect(picked.extras.map((p) => p.photo.id)).toEqual(['fq']);
  });
});

describe('renderReferenceSplit', () => {
  it('renders from the main photo plus at most two extras; the identity sheet and review see up to three', () => {
    const refs = ['main', 'a', 'b', 'c'];
    expect(renderReferenceSplit(refs)).toEqual({ source: 'main', extras: ['a', 'b'], review: ['main', 'a', 'b'] });
    expect(renderReferenceSplit(['main'])).toEqual({ source: 'main', extras: [], review: ['main'] });
  });
});

describe('correctionsFor', () => {
  const v1 = { wrong_direction: 'FACE LEFT', paint_mismatch: 'MATCH PAINT' };
  const v2 = { wrong_wheels: 'MATCH WHEELS' };

  it('adds one correction per earlier failure, from either dictionary, without repeats', () => {
    expect(correctionsFor(['wrong_wheels', 'wrong_direction', 'wrong_wheels'], v1, v2)).toEqual([
      'MATCH WHEELS',
      'FACE LEFT',
    ]);
  });

  it('ignores codes it has no correction for', () => {
    expect(correctionsFor(['made_up', 'paint_mismatch'], v1, v2)).toEqual(['MATCH PAINT']);
  });
});

describe('isRealVehiclePhoto', () => {
  const real = { url: 'https://x/p.jpg', source: 'upload', photo_type: 'exterior', original_filename: 'IMG_0042.jpg' };

  it('accepts an uploaded exterior photo', () => {
    expect(isRealVehiclePhoto(real)).toBe(true);
    expect(isRealVehiclePhoto({ url: 'https://x/p.jpg' })).toBe(true);
  });

  it('rejects studio renders and AI-invented heroes, whatever their angle or score', () => {
    expect(isRealVehiclePhoto({ ...real, source: 'studio_render' })).toBe(false);
    expect(isRealVehiclePhoto({ ...real, source: 'generated' })).toBe(false);
    expect(isRealVehiclePhoto({ ...real, source: 'ai_generated' })).toBe(false);
    expect(isRealVehiclePhoto({ ...real, original_filename: 'generated-hero-Ferrari-Roma.png' })).toBe(false);
    expect(isRealVehiclePhoto({ ...real, original_filename: 'studio-hero-Ferrari-Roma-attempt1.png' })).toBe(false);
  });

  it('rejects interior photos and rows without a URL', () => {
    expect(isRealVehiclePhoto({ ...real, photo_type: 'interior' })).toBe(false);
    expect(isRealVehiclePhoto({ ...real, url: null })).toBe(false);
  });
});

describe('isValidIdentitySheet', () => {
  it('needs wheels, paint and an evidence list', () => {
    expect(isValidIdentitySheet({ wheels: {}, paint: {}, evidence: [] })).toBe(true);
    expect(isValidIdentitySheet({ wheels: {}, paint: {} })).toBe(false);
    expect(isValidIdentitySheet({ paint: {}, evidence: [] })).toBe(false);
    expect(isValidIdentitySheet([{ wheels: {}, paint: {}, evidence: [] }])).toBe(false);
    expect(isValidIdentitySheet(null)).toBe(false);
  });
});

describe('sourceCheckFailure', () => {
  it('says there are no photos only when there are none', () => {
    expect(sourceCheckFailure({ candidates: 0, loaded: 0, classified: 0 })).toBe('no_photos');
  });

  it('says the photos could not be loaded when none of them downloads', () => {
    expect(sourceCheckFailure({ candidates: 2, loaded: 0, classified: 0 })).toBe('photos_unavailable');
  });

  it('says the photo check is unavailable when photos load but none can be checked', () => {
    expect(sourceCheckFailure({ candidates: 1, loaded: 1, classified: 0 })).toBe('check_unavailable');
  });

  it('lets the render go on once at least one photo was checked', () => {
    expect(sourceCheckFailure({ candidates: 3, loaded: 2, classified: 1 })).toBeNull();
  });
});

describe('sourceFailureResponse', () => {
  it('asks for a photo only when the car truly lacks one, and never for an exact 45°', () => {
    for (const reason of ['no_photos', 'no_exterior'] as const) {
      const r = sourceFailureResponse(reason);
      expect(r.status).toBe(400);
      expect(r.body.needsSourcePhoto).toBe(true);
      expect(r.body.error).not.toMatch(/45/);
    }
  });

  it('blames our side, not the photo, when loading or checking fails, and says no render was used', () => {
    for (const reason of ['photos_unavailable', 'check_unavailable'] as const) {
      const r = sourceFailureResponse(reason);
      expect(r.status).toBeGreaterThanOrEqual(500);
      expect(r.body.needsSourcePhoto).toBeUndefined();
      expect(r.body.error).toMatch(/no render was used/i);
    }
  });
});

describe('sourceViewNote', () => {
  it('adds nothing when the main photo is already a left-facing front three-quarter', () => {
    expect(sourceViewNote({ kind: 'exterior_front_quarter', facing: 'left' })).toBeNull();
  });

  it('tells the model to rebuild the locked angle from a right-facing three-quarter without mirroring', () => {
    const note = sourceViewNote({ kind: 'exterior_front_quarter', facing: 'right' })!;
    expect(note).toMatch(/pointing RIGHT/);
    expect(note).toMatch(/never produce a mirror image/i);
    expect(note).toMatch(/45-degree/);
  });

  it('handles a side or straight-front photo and forbids inventing what no photo shows', () => {
    const note = sourceViewNote({ kind: 'exterior_other', facing: null })!;
    expect(note).toMatch(/front or side/);
    expect(note).toMatch(/never add/i);
  });

  it('treats a three-quarter of unknown direction as imperfect too', () => {
    expect(sourceViewNote({ kind: 'exterior_front_quarter', facing: null })).toMatch(/three-quarter/);
  });
});

describe('styleReferenceCrop', () => {
  // The fixed ARK style image is 1536x844; its car spans 22%-75% of the width (about 53%).
  const crop = styleReferenceCrop(1536, 844);

  it('crops so the reference car fills about 78% of the width, the size the render must match', () => {
    const carWidth = (0.75 - 0.22) * 1536;
    expect(carWidth / crop.w).toBeGreaterThan(0.75);
    expect(carWidth / crop.w).toBeLessThan(0.81);
  });

  it('keeps a 3:2 landscape frame inside the image', () => {
    expect(crop.w / crop.h).toBeCloseTo(1.5, 1);
    expect(crop.x).toBeGreaterThanOrEqual(0);
    expect(crop.y).toBeGreaterThanOrEqual(0);
    expect(crop.x + crop.w).toBeLessThanOrEqual(1536);
    expect(crop.y + crop.h).toBeLessThanOrEqual(844);
  });

  it('cuts off the ceiling edge at the top and keeps the whole car with floor below it', () => {
    expect(crop.y).toBeGreaterThan(0.1 * 844);
    expect(crop.y).toBeLessThan(0.30 * 844);
    expect(crop.y + crop.h).toBeGreaterThan(0.87 * 844);
    expect(crop.x).toBeLessThan(0.22 * 1536);
    expect(crop.x + crop.w).toBeGreaterThan(0.75 * 1536);
  });
});
