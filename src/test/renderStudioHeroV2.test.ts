import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// The live studio render (render-studio-hero) runs the v2 recipe by default. These read the function's
// source because it runs on Deno and is not importable here; the pure parts are tested in studioHeroPlan.test.ts.
const source = readFileSync(resolve(process.cwd(), 'supabase/functions/render-studio-hero/index.ts'), 'utf8');
const v2Body = source.slice(source.indexOf('async function renderV2('), source.indexOf('async function reviewContextV2('));

describe('render-studio-hero v2', () => {
  it('runs v2 unless STUDIO_HERO_PIPELINE says v1', () => {
    expect(source).toContain('studioPipeline(Deno.env.get("STUDIO_HERO_PIPELINE"))');
    expect(source).toMatch(/if \(PIPELINE === "v2"\) \{\s*return await renderV2\(/);
  });

  it('never mirrors the source photo', () => {
    expect(v2Body.length).toBeGreaterThan(0);
    expect(v2Body).not.toContain('mirrorDataUrl');
    expect(v2Body).toContain('saveAndReview(ctx, job, prompt, renderRes, false,');
  });

  it('reserves a render only after the photo check, identity sheet and studio reference succeed', () => {
    const reserve = v2Body.indexOf("rpc('studio_reserve_attempt'");
    expect(reserve).toBeGreaterThan(0);
    expect(v2Body.indexOf('classifyDataUrl(')).toBeLessThan(reserve);
    expect(v2Body.indexOf('loadIdentitySheet(')).toBeLessThan(reserve);
    expect(v2Body.indexOf('fetchAsDataUrl(STUDIO_HERO_STYLE_REFERENCE_URL)')).toBeLessThan(reserve);
  });

  it('records the recipe version and reviews with the scored v2 review', () => {
    expect(v2Body).toContain('_version: STUDIO_RECIPE_VERSION');
    expect(v2Body).toContain('recipe_version: STUDIO_RECIPE_VERSION');
    expect(v2Body).toContain('runQcV2(');
  });

  it('only ever renders from real photos of the car', () => {
    expect(source).toContain('.filter(isRealVehiclePhoto)');
  });
});

describe('render-studio-hero source photo checks', () => {
  const shared = readFileSync(resolve(process.cwd(), 'supabase/functions/_shared/studioHero.ts'), 'utf8');

  it('never blames a missing 45° photo when the real problem is loading or checking the photos', () => {
    expect(source).not.toContain('Add a front 45° exterior photo first');
    expect(source.match(/sourceCheckFailure\(/g)?.length).toBeGreaterThanOrEqual(2); // v2 and the v1 rollback path
    expect(source).toContain('sourceFailureResponse(');
  });

  it('tells the render when the main photo is not the final angle', () => {
    expect(v2Body).toContain('sourceViewNote(main)');
  });

  it('classifies any front three-quarter as one, whichever way it faces and even if not exactly 45°', () => {
    expect(shared).toMatch(/facing either direction/);
    expect(shared).toMatch(/not exactly 45 degrees/);
  });
});

describe('studio-hero-benchmark', () => {
  it('tests the same viewpoint paragraph the live render uses', () => {
    const bench = readFileSync(resolve(process.cwd(), 'supabase/functions/studio-hero-benchmark/index.ts'), 'utf8');
    expect(bench).toContain('sourceViewNote(mainView)');
  });
});

describe('render-studio-hero vision calls', () => {
  it('go through one helper that retries without a refused reasoning effort', () => {
    expect(source.match(/fetch\(aiChatUrl\(\)/g)?.length).toBe(1);
    expect(source).toContain('rejectsReasoningEffort(res.status, body)');
  });

  it("return the provider's refusal with \"photo check unavailable\"", () => {
    expect(source).toContain('reason === "check_unavailable" && lastVisionFailure');
    expect(source).toContain('lastVisionFailure = null;');
  });
});

describe('studio style reference (v2.6)', () => {
  const bench = readFileSync(resolve(process.cwd(), 'supabase/functions/studio-hero-benchmark/index.ts'), 'utf8');

  it('the v2 render, its re-review and the benchmark send the cropped style image', () => {
    expect(v2Body).toContain('croppedStyleReference(');
    expect(source.slice(source.indexOf('if (reviewJobId)'), source.indexOf('// Enforce the 3-render cap'))).toContain('croppedStyleReference(');
    expect(bench).toContain('croppedStyleReference(');
  });
});

describe('v2.7 setup fixes', () => {
  const bench = readFileSync(resolve(process.cwd(), 'supabase/functions/studio-hero-benchmark/index.ts'), 'utf8');
  const qcV2 = source.slice(source.indexOf('async function runQcV2('), source.indexOf('async function loadIdentitySheet('));

  it('A: the live v2 render and the benchmark ask for a 3:2 image and pad a portrait main photo', () => {
    expect(v2Body).toContain('aspectRatio: "3:2"');
    expect(v2Body).toContain('padToLandscape(');
    expect(bench).toContain('aspectRatio: "3:2"');
    expect(bench).toContain('padToLandscape(');
  });

  it('B: the benchmark picks photos exactly like the live render', () => {
    expect(bench).toContain('pickRenderReferences(');
  });

  it('C: both check that extra photos show the same car before the identity sheet and render', () => {
    expect(v2Body.indexOf('keepSameCar(')).toBeGreaterThan(0);
    expect(v2Body.indexOf('keepSameCar(')).toBeLessThan(v2Body.indexOf('loadIdentitySheet('));
    expect(bench.indexOf('keepSameCar(')).toBeGreaterThan(0);
    expect(bench.indexOf('keepSameCar(')).toBeLessThan(bench.indexOf('identityRevision('));
  });

  it('D: render and review label every image', () => {
    expect(v2Body).toContain('renderImageLabels(');
    expect(qcV2).toContain('reviewImageLabels(');
    expect(bench).toContain('renderImageLabels(');
    expect(bench).toContain('reviewImageLabels(');
  });
});

describe('support can use a rejected live render (v2.11)', () => {
  const dialog = readFileSync(resolve(process.cwd(), 'src/components/super-admin/StudioHeroReviewDialog.tsx'), 'utf8');
  const migration = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261204120000_studio_use_render.sql'), 'utf8');

  it('the review screen lists live renders and calls super_admin_studio_use_render', () => {
    expect(dialog).toContain('liveRenderAttempts(');
    expect(dialog).toContain("rpc('super_admin_studio_use_render'");
  });

  it('the migration is super-admin only, idempotent, promotes in one transaction and is audited', () => {
    expect(migration).toMatch(/create or replace function public\.super_admin_studio_use_render/i);
    expect(migration).toMatch(/is_super_admin\(auth\.uid\(\)\)/);
    expect(migration).toMatch(/for update/i);
    expect(migration).toMatch(/'support_approved'/);
    expect(migration).toMatch(/studio_hero_audit/);
    expect(migration).toMatch(/revoke all on function public\.super_admin_studio_use_render\(uuid\) from public, anon/i);
    expect(migration).toMatch(/coalesce\(b\.studio_score,0\)<6/);
  });
});
