import { describe, expect, it } from 'vitest';
import {
  carLabel,
  classifyReply,
  isGeneratedImageUrl,
  nextStep,
  planCar,
  registrationRow,
  storagePathFromUrl,
  undoPlan,
  type BatchCar,
  type CarLogEntry,
  type PlanOptions,
} from '../../scripts/studio/studioBatch';

const BASE = 'https://example.supabase.co/storage/v1/object/public/vehicle-photos';
const opts: PlanOptions = { minRate: 100, registerImageUrl: false, useGeneratedImages: false, rerender: false };

const car = (over: Partial<BatchCar> = {}): BatchCar => ({
  id: 'car-1',
  year: 2024,
  make: 'Ferrari',
  model: 'Roma',
  current_rate: 1000,
  image_url: `${BASE}/team/vehicles/car-1/photo.jpg`,
  archived_at: null,
  trashed_at: null,
  photos: [{ id: 'p1', url: `${BASE}/team/vehicles/car-1/photo.jpg`, source: 'uploaded', photo_type: 'hero', original_filename: 'photo.jpg' }],
  liveJobs: 0,
  ...over,
});

describe('which cars the batch renders', () => {
  it('renders a listed car with a real photo, with the renders it has left', () => {
    expect(planCar(car(), opts)).toEqual({ action: 'render', rendersLeft: 3 });
    expect(planCar(car({ liveJobs: 1 }), opts)).toEqual({ action: 'render', rendersLeft: 2 });
  });

  it('never renders test cars, archived cars, or cars with no renders left', () => {
    expect(planCar(car({ current_rate: 2 }), opts)).toMatchObject({ action: 'skip', reason: expect.stringMatching(/test car/) });
    expect(planCar(car({ archived_at: '2026-12-03' }), opts)).toMatchObject({ action: 'skip', reason: 'archived' });
    expect(planCar(car({ trashed_at: '2026-12-03' }), opts)).toMatchObject({ action: 'skip', reason: 'archived' });
    expect(planCar(car({ liveJobs: 3 }), opts)).toMatchObject({ action: 'skip', reason: expect.stringMatching(/no renders left/) });
  });

  it('leaves a car whose hero is already a studio render, unless asked to render again', () => {
    const rendered = car({
      photos: [
        { id: 'r1', url: `${BASE}/team/vehicles/car-1/studio-hero-1.png`, source: 'studio_render', photo_type: 'hero', original_filename: 'studio-hero-a.png' },
        { id: 'p1', url: `${BASE}/team/vehicles/car-1/photo.jpg`, source: 'uploaded', photo_type: 'exterior', original_filename: 'photo.jpg' },
      ],
    });
    expect(planCar(rendered, opts)).toMatchObject({ action: 'skip', reason: expect.stringMatching(/already a studio render/) });
    expect(planCar(rendered, { ...opts, rerender: true })).toEqual({ action: 'render', rendersLeft: 3 });
  });

  it('a car with only a listing image is skipped unless registering is asked for', () => {
    const listingOnly = car({ photos: [], image_url: `${BASE}/team/vehicles/car-1/listing.jpg` });
    expect(planCar(listingOnly, opts)).toMatchObject({ action: 'skip', reason: expect.stringMatching(/register-image-url/) });
    expect(planCar(listingOnly, { ...opts, registerImageUrl: true })).toEqual({ action: 'register_then_render', rendersLeft: 3 });
  });

  it('an AI-generated listing image is registered only on an explicit decision', () => {
    const generated = car({ photos: [], image_url: `${BASE}/team/generated/car-1/hero.jpg` });
    expect(planCar(generated, { ...opts, registerImageUrl: true })).toMatchObject({ action: 'skip', reason: expect.stringMatching(/AI-generated/) });
    expect(planCar(generated, { ...opts, registerImageUrl: true, useGeneratedImages: true })).toEqual({ action: 'register_then_render', rendersLeft: 3 });
  });

  it('a generated photo row is never a render source and is not registered twice', () => {
    const url = `${BASE}/owner/generated/car-1/hero-1.png`;
    const genRow = car({ photos: [{ id: 'g1', url, source: 'generated', photo_type: 'hero', original_filename: null }], image_url: url });
    expect(planCar(genRow, { ...opts, registerImageUrl: true, useGeneratedImages: true })).toMatchObject({ action: 'skip', reason: expect.stringMatching(/marked as generated/) });
  });

  it('a car with no image at all is skipped', () => {
    expect(planCar(car({ photos: [], image_url: null }), { ...opts, registerImageUrl: true })).toMatchObject({ action: 'skip' });
  });
});

describe('listing image registration', () => {
  it('recognises the old generator folder in either owner or team folders', () => {
    expect(isGeneratedImageUrl(`${BASE}/team/generated/car-1/hero.jpg`)).toBe(true);
    expect(isGeneratedImageUrl(`${BASE}/generated/car-1/hero.jpg`)).toBe(true);
    expect(isGeneratedImageUrl(`${BASE}/team/vehicles/car-1/photo.jpg`)).toBe(false);
    expect(isGeneratedImageUrl(null)).toBe(false);
  });

  it('keeps the storage path of a public URL', () => {
    expect(storagePathFromUrl(`${BASE}/team/generated/car-1/hero.png?x=1`)).toBe('team/generated/car-1/hero.png');
    expect(storagePathFromUrl('https://cdn.example.com/car.jpg')).toBeNull();
  });

  it('registers the image already shown as hero, says where it came from, and passes the render source filter', () => {
    const c = car({ photos: [], image_url: `${BASE}/team/generated/car-1/hero.png` });
    const row = registrationRow(c, 'user-1', 'team-1', '2026-12-03T00:00:00Z');
    expect(row).toMatchObject({
      vehicle_id: 'car-1', user_id: 'user-1', team_id: 'team-1', url: c.image_url,
      storage_path: 'team/generated/car-1/hero.png', photo_type: 'hero', is_visible: true, source: 'uploaded',
      ai_analysis: { registered_by: 'studio-batch', origin: 'vehicles.image_url', origin_generated: true },
    });
    // The function skips file names that look like renders or generated images.
    expect(row.original_filename).not.toMatch(/studio-hero|ai-hero|generated/i);
    expect(row.original_filename).toBe('listing-image-car-1.png');
    expect(planCar({ ...c, photos: [{ id: 'new', ...row }] }, opts)).toEqual({ action: 'render', rendersLeft: 3 });
  });

  it('names cars the way the team sees them', () => {
    expect(carLabel(car())).toBe('2024 Ferrari Roma');
    expect(carLabel({ year: null, make: 'Audi', model: 'S8' })).toBe('Audi S8');
  });
});

describe('what a render-studio-hero reply means', () => {
  it('a promoted render is a pass', () => {
    expect(classifyReply(200, { success: true, imageUrl: 'u', attemptsUsed: 1 })).toEqual({ kind: 'pass', imageUrl: 'u' });
  });

  it('a failed review with renders left is rendered again; the last one is escalated', () => {
    const failed = classifyReply(200, { success: false, qcFailed: true, failures: ['detail_mismatch'], attemptsRemaining: 2, escalated: false });
    expect(failed).toEqual({ kind: 'qc_failed', failures: ['detail_mismatch'], rendersLeft: 2 });
    expect(nextStep(failed, 2, 0)).toEqual({ step: 'render_again' });
    expect(nextStep(failed, 0, 0)).toEqual({ step: 'done', outcome: 'escalated' });
    const third = classifyReply(200, { success: false, qcFailed: true, failures: ['wrong_direction'], escalated: true, attemptsRemaining: 0 });
    expect(nextStep(third, 0, 0)).toEqual({ step: 'done', outcome: 'escalated' });
  });

  it('the render limit reply is escalated, not retried', () => {
    const r = classifyReply(400, { success: false, error: 'Render limit reached — Exotiq support has been notified', escalated: true });
    expect(r.kind).toBe('escalated');
    expect(nextStep(r, 0, 0)).toEqual({ step: 'done', outcome: 'escalated' });
  });

  it('a review that could not run leaves the car waiting', () => {
    const r = classifyReply(200, { success: false, reviewPending: true, error: 'Quality review is unavailable.' });
    expect(nextStep(r, 2, 0)).toEqual({ step: 'done', outcome: 'waiting' });
  });

  it('photo problems the operator must fix stop the car without a retry', () => {
    for (const reason of ['no_photos', 'no_exterior', 'different_cars']) {
      const r = classifyReply(reason === 'different_cars' ? 409 : 400, { success: false, reason, error: 'x' });
      expect(r).toMatchObject({ kind: 'no_render', retryable: false });
      expect(nextStep(r, 3, 0)).toEqual({ step: 'done', outcome: 'fail' });
    }
    const paint = classifyReply(409, { success: false, paintConflict: true, error: 'Check paint color' });
    expect(nextStep(paint, 3, 0)).toEqual({ step: 'done', outcome: 'fail' });
  });

  it('our own outages before a render is reserved are retried once', () => {
    for (const [status, body] of [
      [503, { success: false, reason: 'check_unavailable', error: 'The photo check is unavailable', detail: 'AI provider: 500' }],
      [502, { success: false, reason: 'photos_unavailable', error: 'photos could not be loaded' }],
      [502, { success: false, error: 'Could not describe this vehicle from its photos.' }],
      [422, { success: false, error: 'Studio reference is unavailable. No image was generated.' }],
    ] as const) {
      const r = classifyReply(status, body);
      expect(r).toMatchObject({ kind: 'no_render', retryable: true });
      expect(nextStep(r, 3, 0)).toEqual({ step: 'retry_after_pause' });
      expect(nextStep(r, 3, 1)).toEqual({ step: 'done', outcome: 'fail' });
    }
  });

  it('a failed image call used a render: retried while renders are left', () => {
    const r = classifyReply(500, { success: false, error: 'Studio render failed' });
    expect(r.kind).toBe('render_error');
    expect(nextStep(r, 1, 0)).toEqual({ step: 'render_again' });
    expect(nextStep(r, 0, 0)).toEqual({ step: 'done', outcome: 'fail' });
  });

  it('a passed render that could not be promoted is reported, never retried', () => {
    const r = classifyReply(500, { success: false, error: 'Could not promote reviewed photo. Current hero is unchanged.' });
    expect(r.kind).toBe('promote_error');
    expect(nextStep(r, 2, 0)).toEqual({ step: 'done', outcome: 'fail' });
  });

  it('rate limits, credits, sign-in and configuration stop the whole batch', () => {
    for (const [status, body] of [
      [429, { success: false, error: 'Rate limit exceeded.' }],
      [402, { success: false, error: 'AI credits exhausted.' }],
      [401, { success: false, error: 'Authentication required' }],
      [403, { success: false, error: 'Not a member of this team' }],
      [500, { success: false, error: 'Service not configured' }],
      [400, { success: false, error: 'Studio hero renders are disabled for this team' }],
    ] as const) {
      expect(nextStep(classifyReply(status, body), 3, 0)).toEqual({ step: 'stop_batch' });
    }
  });

  it('a reply with no body still says what happened', () => {
    expect(classifyReply(504, null)).toEqual({ kind: 'render_error', error: 'HTTP 504' });
    expect(classifyReply(409, { success: false, error: 'A render or review is already in progress' })).toMatchObject({ kind: 'no_render', retryable: false });
  });
});

describe('undo', () => {
  const entry = (over: Partial<CarLogEntry>): CarLogEntry => ({ type: 'car', vehicleId: 'car-1', outcome: 'pass', ...over });

  it('puts the old hero back on a promoted car and hides the render', () => {
    expect(undoPlan([entry({ before: { imageUrl: 'old', heroPhotoId: 'p1' }, after: { imageUrl: 'new', heroPhotoId: 'r1' } })]))
      .toEqual([{ action: 'restore_hero', vehicleId: 'car-1', photoId: 'p1', renderPhotoId: 'r1' }]);
  });

  it('for a registered car: puts the listing image back and removes the registered row', () => {
    expect(undoPlan([entry({
      before: { imageUrl: 'listing', heroPhotoId: null }, after: { imageUrl: 'new', heroPhotoId: 'r1' }, registeredPhotoId: 'reg1',
    })])).toEqual([
      { action: 'restore_image_url', vehicleId: 'car-1', imageUrl: 'listing', renderPhotoId: 'r1' },
      { action: 'delete_registered', vehicleId: 'car-1', photoId: 'reg1' },
    ]);
  });

  it('cars that did not pass change nothing except removing a registered row', () => {
    expect(undoPlan([
      entry({ vehicleId: 'a', outcome: 'escalated', before: { imageUrl: 'x', heroPhotoId: 'p' } }),
      entry({ vehicleId: 'b', outcome: 'skipped' }),
      entry({ vehicleId: 'c', outcome: 'fail', before: { imageUrl: 'x', heroPhotoId: null }, registeredPhotoId: 'reg' }),
    ])).toEqual([{ action: 'delete_registered', vehicleId: 'c', photoId: 'reg' }]);
  });

  it('over two runs of one car, goes back to the state before the first', () => {
    expect(undoPlan([
      entry({ outcome: 'escalated', before: { imageUrl: 'orig', heroPhotoId: 'p1' } }),
      entry({ outcome: 'pass', before: { imageUrl: 'orig', heroPhotoId: 'p1' }, after: { imageUrl: 'r', heroPhotoId: 'r2' } }),
    ])).toEqual([{ action: 'restore_hero', vehicleId: 'car-1', photoId: 'p1', renderPhotoId: 'r2' }]);
  });
});
