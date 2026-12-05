import { describe, expect, it } from 'vitest';
import { currencyLabel, currencyOptions, localeLabel, localeOptions } from '@/lib/businessRegionOptions';
import { hasUnsavedChanges } from '@/lib/unsavedChanges';

// Council round 2, area C (Fable F48): Business asked the operator to type "USD" and "en-US" into text fields.
// They are selects of the supported values now, and a value already stored on the team is never lost.
describe('Settings → Business: currency and number format choices', () => {
  it('offers the supported currencies by name, with the code', () => {
    const options = currencyOptions('USD');
    expect(options.map((o) => o.value)).toEqual(['USD', 'GBP', 'CAD', 'AUD', 'EUR']);
    expect(options[0].label).toBe('US Dollar (USD)');
    expect(currencyLabel('GBP')).toBe('British Pound (GBP)');
  });

  it('keeps a stored currency that is not on the list, so saving the form cannot change it', () => {
    const options = currencyOptions('aed');
    expect(options.map((o) => o.value)).toContain('AED');
    expect(options).toHaveLength(6);
  });

  it('offers the supported number and date formats as a place and a sample date, not a code', () => {
    const options = localeOptions('en-US');
    expect(options.map((o) => o.value)).toEqual(['en-US', 'en-GB', 'en-CA', 'en-AU', 'en-IE']);
    expect(options[0].label).toBe('United States · Dec 31, 2026');
    expect(localeLabel('en-GB')).toBe('United Kingdom · 31 Dec 2026');
  });

  it('keeps a stored format that is not on the list, and survives one the browser cannot read', () => {
    expect(localeOptions('fr-FR').map((o) => o.value)).toContain('fr-FR');
    expect(localeLabel('not_a_locale')).toBe('not_a_locale');
    expect(localeOptions('').map((o) => o.value)).toHaveLength(5);
  });
});

// Opus F15 / Sonnet N5 / Fable F27: a form written only by its Save button says when there is something to save.
describe('unsaved changes', () => {
  it('is false until something is loaded, and while the form equals what was loaded', () => {
    expect(hasUnsavedChanges(null, { a: 1 })).toBe(false);
    expect(hasUnsavedChanges({ a: 1, b: ['x'] }, { b: ['x'], a: 1 })).toBe(false);
  });

  it('is true when any value differs, at any depth', () => {
    expect(hasUnsavedChanges({ a: 1, address: { city: 'Sampletown' } }, { a: 1, address: { city: 'Elsewhere' } })).toBe(true);
    expect(hasUnsavedChanges({ methods: ['cash', 'zelle'] }, { methods: ['cash'] })).toBe(true);
  });

  it('treats a key that is undefined as absent', () => {
    expect(hasUnsavedChanges({ a: 1 }, { a: 1, b: undefined })).toBe(false);
  });
});
