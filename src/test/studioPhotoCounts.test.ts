import { describe, expect, it } from 'vitest';
import { countsTowardPhotos, renderSourcePhoto, studioVehicleLabel } from '@/lib/studioPhotoCounts';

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
