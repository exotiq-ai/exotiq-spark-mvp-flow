import { describe, expect, it } from 'vitest';
import { countsTowardPhotos, liveRenderAttempts, renderSourcePhoto, studioVehicleLabel } from '@/lib/studioPhotoCounts';

describe('countsTowardPhotos', () => {
  it('counts the operator\'s photos and a promoted studio render', () => {
    expect(countsTowardPhotos({ source: 'upload', is_visible: true })).toBe(true);
    expect(countsTowardPhotos({ source: null })).toBe(true);
    expect(countsTowardPhotos({ source: 'studio_render', is_visible: true })).toBe(true);
  });

  it('leaves out studio renders that were never shown (failed or waiting)', () => {
    expect(countsTowardPhotos({ source: 'studio_render', is_visible: false })).toBe(false);
  });
});

describe('studioVehicleLabel', () => {
  it('tells same-name cars apart by their photo count', () => {
    expect(studioVehicleLabel({ year: 2023, make: 'Porsche', model: '911 Turbo S' }, 3)).toBe('2023 Porsche 911 Turbo S · 3 photos');
    expect(studioVehicleLabel({ year: null, make: 'Porsche', model: '911 Turbo S' }, 1)).toBe('Porsche 911 Turbo S · 1 photo');
    expect(studioVehicleLabel({ year: 2023, make: 'Porsche', model: '911 Turbo S' }, 0)).toBe('2023 Porsche 911 Turbo S · no photos');
  });
});

describe('renderSourcePhoto (v2.9)', () => {
  const photos = [{ id: 'a', url: 'https://x/a.jpg' }, { id: 'b', url: 'https://x/b.jpg' }];

  it('shows the photo the render actually used', () => {
    expect(renderSourcePhoto({ source_photo_ids: ['b', 'a'] }, photos)).toEqual({ url: 'https://x/b.jpg', label: 'Photo used' });
  });

  it('says when it can only guess', () => {
    expect(renderSourcePhoto(null, photos, 'https://x/a.jpg')).toEqual({ url: 'https://x/a.jpg', label: 'Original reference' });
    expect(renderSourcePhoto({ source_photo_ids: ['gone'] }, photos, 'https://x/a.jpg')).toEqual({ url: 'https://x/a.jpg', label: 'Original reference' });
  });
});

describe('liveRenderAttempts (v2.11)', () => {
  const photos = [
    { id: 'r1', url: 'https://x/r1.jpeg' },
    { id: 'r2', url: 'https://x/r2.jpeg' },
  ];
  const job = (o: Record<string, unknown>) => ({
    id: 'j', vehicle_id: 'v', status: 'failed', attempt_number: 1, created_at: '2026-12-04T20:00:00Z', archived_at: null,
    render_photo_id: 'r1', review_details: { notes: 'wall too prominent' }, error: null, ...o,
  });

  it('lists the car\'s live renders newest first, with their image and why they failed', () => {
    const list = liveRenderAttempts([
      job({ id: 'a', attempt_number: 1, created_at: '2026-12-04T20:00:00Z' }),
      job({ id: 'b', attempt_number: 2, created_at: '2026-12-04T20:01:00Z', render_photo_id: 'r2', review_details: { notes: 'no reflection' } }),
      job({ id: 'other', vehicle_id: 'w' }),
    ], photos, 'v');
    expect(list.map((a) => a.jobId)).toEqual(['b', 'a']);
    expect(list[0]).toMatchObject({ attempt: 2, url: 'https://x/r2.jpeg', notes: 'no reflection', canUse: true });
  });

  it('offers "use this render" only for a rejected render that still has its image', () => {
    const list = liveRenderAttempts([
      job({ id: 'passed', status: 'passed' }),
      job({ id: 'noimg', render_photo_id: null, review_details: null, error: 'render_500' }),
      job({ id: 'archived', archived_at: '2026-12-04T21:00:00Z' }),
      job({ id: 'escalated', status: 'escalated' }),
    ], photos, 'v');
    const can = Object.fromEntries(list.map((a) => [a.jobId, a.canUse]));
    expect(can).toEqual({ passed: false, noimg: false, escalated: true });
    expect(list.find((a) => a.jobId === 'noimg')?.notes).toBe('render_500');
  });
});
