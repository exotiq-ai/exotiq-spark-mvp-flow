import { describe, expect, it } from 'vitest';
import { countsTowardPhotos, studioVehicleLabel } from '@/lib/studioPhotoCounts';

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
