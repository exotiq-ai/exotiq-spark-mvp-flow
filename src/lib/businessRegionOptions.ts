// Settings → Business: the choices for "Currency" and "Number and date format".
// Both were free-text fields that asked the operator to type a code ("USD", "en-US"). The supported values are
// the ones the country list already knows; a value stored on the team that is not among them is kept as an
// extra choice, so opening and saving the form never changes it.

import { SUPPORTED_COUNTRIES } from '@/lib/countryDefaults';

export interface RegionOption {
  value: string;
  label: string;
}

const unique = (values: string[]) => [...new Set(values.filter(Boolean))];

const displayName = (type: 'currency' | 'region', code: string): string | null => {
  try {
    const name = new Intl.DisplayNames(['en'], { type }).of(code);
    return name && name !== code ? name : null;
  } catch {
    return null;
  }
};

/** "US Dollar (USD)". The code alone when the browser has no name for it. */
export function currencyLabel(code: string): string {
  const name = displayName('currency', code);
  return name ? `${name} (${code})` : code;
}

// A fixed day, so the sample never changes under the reader. Noon UTC keeps it the 31st in every zone.
const SAMPLE_DAY = new Date(Date.UTC(2026, 11, 31, 12));

/** "United Kingdom · 31 Dec 2026": where the format is from, and what a date looks like in it. */
export function localeLabel(locale: string): string {
  let sample = '';
  try {
    sample = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      .format(SAMPLE_DAY)
      .replace(/[\u202f\u00a0]/g, ' ');
  } catch {
    return locale;
  }
  const region = locale.split('-')[1];
  const place = (region && displayName('region', region.toUpperCase())) || locale;
  return `${place} · ${sample}`;
}

/** Supported currencies, plus the stored one when it is not among them. */
export function currencyOptions(current: string | null | undefined): RegionOption[] {
  const stored = (current ?? '').trim().toUpperCase();
  return unique([...SUPPORTED_COUNTRIES.map((c) => c.currency), stored]).map((value) => ({
    value,
    label: currencyLabel(value),
  }));
}

/** Supported number and date formats, plus the stored one when it is not among them. */
export function localeOptions(current: string | null | undefined): RegionOption[] {
  const stored = (current ?? '').trim();
  return unique([...SUPPORTED_COUNTRIES.map((c) => c.locale), stored]).map((value) => ({
    value,
    label: localeLabel(value),
  }));
}
