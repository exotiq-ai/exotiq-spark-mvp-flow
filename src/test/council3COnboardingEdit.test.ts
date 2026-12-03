import { describe, expect, it } from 'vitest';
import { getCountryDefaults } from '@/lib/countryDefaults';
import {
  onboardingStep1Valid,
  onboardingStep1Writes,
  onboardingTaxWrite,
  type Step1WriteInput,
} from '@/lib/onboardingEditWrites';

// Council round 2, area C (Fable N2 / Opus F3): My Account → "Edit Setup" opens the setup wizard in edit mode.
// Saving its first step renamed the team and reset currency, locale, tax label, tax rate and "rates include
// tax" to the country's defaults, over what was set in Settings → Business. First run must stay as it was.
const base: Step1WriteInput = {
  isEditMode: false,
  companyName: '  Example Exotics ',
  phone: ' +1 555 010 1234 ',
  website: 'https://example.com',
  profileBusinessAddress: { street: '1 Example Way', city: 'Sampletown', formatted: '1 Example Way, Sampletown' },
  teamBusinessAddress: { line1: '1 Example Way', city: 'Sampletown', region: '', postal_code: '', country: '' },
  countryDefaults: getCountryDefaults('GB'),
  currentTeamName: 'My Fleet',
  currentSupportPhone: '',
};

describe('setup wizard, step 1: first run (unchanged)', () => {
  const writes = onboardingStep1Writes(base);

  it('writes the company name and contact details to the profile', () => {
    expect(writes.profile).toEqual({
      company_name: '  Example Exotics ',
      phone: ' +1 555 010 1234 ',
      website: 'https://example.com',
      business_address: base.profileBusinessAddress,
    });
  });

  it('seeds region, currency, number format and tax from the country, with the address and support phone', () => {
    expect(writes.team).toEqual({
      country_code: 'GB',
      currency: 'GBP',
      locale: 'en-GB',
      tax_label: 'VAT',
      tax_rate_percent: 20,
      tax_inclusive: true,
      business_address: base.teamBusinessAddress,
      support_phone: '+1 555 010 1234',
    });
  });

  it('renames the team to the trimmed company name when it differs', () => {
    expect(writes.renameTeamTo).toBe('Example Exotics');
    expect(onboardingStep1Writes({ ...base, currentTeamName: 'Example Exotics' }).renameTeamTo).toBeNull();
    expect(onboardingStep1Writes({ ...base, companyName: 'X' }).renameTeamTo).toBeNull();
  });

  it('leaves out the address when none was entered and never replaces a support phone already set', () => {
    const next = onboardingStep1Writes({
      ...base,
      teamBusinessAddress: null,
      profileBusinessAddress: null,
      currentSupportPhone: '+1 555 000 0000',
    });
    expect(next.team).not.toHaveProperty('business_address');
    expect(next.team).not.toHaveProperty('support_phone');
    expect(next.team).toHaveProperty('currency', 'GBP');
  });
});

describe('setup wizard, step 1: edit mode', () => {
  const writes = onboardingStep1Writes({ ...base, isEditMode: true, currentTeamName: 'Example Rentals' });

  it('does not rename the team', () => {
    expect(writes.renameTeamTo).toBeNull();
  });

  it('does not write a company name to the profile', () => {
    expect(writes.profile).not.toHaveProperty('company_name');
    expect(writes.profile).toEqual({
      phone: ' +1 555 010 1234 ',
      website: 'https://example.com',
    });
  });

  it('does not touch the team region, currency, number format or tax', () => {
    for (const key of ['country_code', 'currency', 'locale', 'tax_label', 'tax_rate_percent', 'tax_inclusive']) {
      expect(writes.team).not.toHaveProperty(key);
    }
    // Round 3 (Opus M2): the address is not written either; Settings → Business is its one editor.
    expect(writes.team).toEqual({ support_phone: '+1 555 010 1234' });
  });

  it('writes nothing to the team when there is no address and a support phone already exists', () => {
    const next = onboardingStep1Writes({
      ...base,
      isEditMode: true,
      teamBusinessAddress: null,
      currentSupportPhone: '+1 555 000 0000',
    });
    expect(next.team).toBeNull();
  });
});

describe('setup wizard, step 2: tax', () => {
  const defaults = getCountryDefaults('GB');

  it('first run: what was typed, with blanks falling back to the country default', () => {
    expect(
      onboardingTaxWrite({ isEditMode: false, taxRatePercent: ' 8.5 ', taxLabel: ' Sales tax ', taxInclusive: false, countryDefaults: defaults }),
    ).toEqual({ tax_rate_percent: 8.5, tax_label: 'Sales tax', tax_inclusive: false });
    expect(
      onboardingTaxWrite({ isEditMode: false, taxRatePercent: '', taxLabel: '', taxInclusive: undefined, countryDefaults: defaults }),
    ).toEqual({ tax_rate_percent: 20, tax_label: 'VAT', tax_inclusive: true });
  });

  it('edit mode: no tax write at all, so the rate set in Settings → Business survives', () => {
    expect(
      onboardingTaxWrite({ isEditMode: true, taxRatePercent: '', taxLabel: '', taxInclusive: undefined, countryDefaults: defaults }),
    ).toBeNull();
    expect(
      onboardingTaxWrite({ isEditMode: true, taxRatePercent: '5', taxLabel: 'GST', taxInclusive: true, countryDefaults: defaults }),
    ).toBeNull();
  });
});

describe('setup wizard, step 1: can it be saved', () => {
  const ok = { isEditMode: false, companyName: 'Example Exotics', hasBusinessAddress: true, phone: '5550101234', website: '' };

  it('first run needs a company name, an address and a phone', () => {
    expect(onboardingStep1Valid(ok)).toBe(true);
    expect(onboardingStep1Valid({ ...ok, companyName: ' ' })).toBe(false);
    expect(onboardingStep1Valid({ ...ok, hasBusinessAddress: false })).toBe(false);
    expect(onboardingStep1Valid({ ...ok, phone: '123' })).toBe(false);
    expect(onboardingStep1Valid({ ...ok, website: 'example.com' })).toBe(false);
    expect(onboardingStep1Valid({ ...ok, website: 'https://example.com' })).toBe(true);
  });

  it('edit mode does not ask for the name: it is not a field of that form', () => {
    expect(onboardingStep1Valid({ ...ok, isEditMode: true, companyName: '' })).toBe(true);
    expect(onboardingStep1Valid({ ...ok, isEditMode: true, companyName: '', phone: '' })).toBe(false);
    expect(onboardingStep1Valid({ ...ok, isEditMode: true, companyName: '', hasBusinessAddress: false })).toBe(true);
  });
});
