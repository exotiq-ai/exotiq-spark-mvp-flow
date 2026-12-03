// What the setup wizard (src/pages/Onboarding.tsx) may write, first run versus "Edit Setup".
//
// First run: the wizard is the only form the owner has seen, so step 1 names the team and seeds its region,
// currency, number format and tax from the country, and step 2 writes the tax the owner confirmed.
//
// Edit mode (/onboarding?edit=true, from Settings → My Account → Edit Setup): the team already has those
// settings, and they have one home, Settings → Business. Saving step 1 used to rename the team and reset
// currency, locale, tax label, tax rate and "rates include tax" to the country's defaults, so an operator who
// opened Edit Setup to change a phone number lost the tax rate set in Business, without being told. In edit mode
// the wizard now writes only what it actually edits: the phone, the website and locations. The business address,
// like the name, is shown read-only there with a link to Settings → Business, its one editor.

import type { CountryDefaults } from '@/lib/countryDefaults';

/** teams.business_address, as invoices and Settings → Business read it. */
export interface TeamBusinessAddressWrite {
  line1?: string;
  line2?: string;
  city?: string;
  region?: string;
  postal_code?: string;
  country?: string;
}

export interface Step1WriteInput {
  isEditMode: boolean;
  companyName: string;
  phone: string;
  website: string;
  /** The address as the wizard holds it (stored on the profile as typed). Null when none was entered. */
  profileBusinessAddress: Record<string, unknown> | null;
  /** The same address in the team's shape. Null when none was entered. */
  teamBusinessAddress: TeamBusinessAddressWrite | null;
  /** Defaults for the country chosen in the wizard. */
  countryDefaults: CountryDefaults;
  currentTeamName: string | null | undefined;
  currentSupportPhone: string | null | undefined;
}

export interface Step1Writes {
  /** Update for the owner's `profiles` row. */
  profile: Record<string, unknown>;
  /** Update for the `teams` row, or null when there is nothing to write. */
  team: Record<string, unknown> | null;
  /** New team name for the `rename_team` RPC, or null to leave the name alone. */
  renameTeamTo: string | null;
}

export function onboardingStep1Writes(input: Step1WriteInput): Step1Writes {
  const phone = (input.phone ?? '').trim();

  // Written in both modes: the address is the copy used on tax invoices and the marketplace readiness check,
  // and the phone only fills an empty support phone (it never replaces one set in Business).
  const teamContact: Record<string, unknown> = {
    ...(input.teamBusinessAddress ? { business_address: input.teamBusinessAddress } : {}),
    ...(phone && !(input.currentSupportPhone ?? '').trim() ? { support_phone: phone } : {}),
  };

  const profileContact: Record<string, unknown> = {
    phone: input.phone,
    website: input.website,
    business_address: input.profileBusinessAddress,
  };

  if (input.isEditMode) {
    // No address: in edit mode it is not a field of the wizard (Settings → Business edits it).
    const profileEdit: Record<string, unknown> = { phone: input.phone, website: input.website };
    const teamEdit: Record<string, unknown> = phone && !(input.currentSupportPhone ?? '').trim() ? { support_phone: phone } : {};
    return {
      profile: profileEdit,
      team: Object.keys(teamEdit).length > 0 ? teamEdit : null,
      renameTeamTo: null,
    };
  }

  const defaults = input.countryDefaults;
  const trimmedCompany = (input.companyName ?? '').trim();
  return {
    profile: { company_name: input.companyName, ...profileContact },
    team: {
      country_code: defaults.country_code,
      currency: defaults.currency,
      locale: defaults.locale,
      tax_label: defaults.tax_label,
      tax_rate_percent: defaults.tax_rate_percent,
      tax_inclusive: defaults.tax_inclusive,
      ...teamContact,
    },
    renameTeamTo:
      trimmedCompany.length >= 2 && trimmedCompany !== (input.currentTeamName ?? '').trim() ? trimmedCompany : null,
  };
}

export interface TaxWriteInput {
  isEditMode: boolean;
  taxRatePercent: string | null | undefined;
  taxLabel: string | null | undefined;
  taxInclusive: boolean | null | undefined;
  countryDefaults: CountryDefaults;
}

export interface TaxWrite {
  tax_rate_percent: number;
  tax_label: string;
  tax_inclusive: boolean;
}

/**
 * Step 2's tax write. First run: what the owner typed, with a blank falling back to the country default so
 * quotes always total. Edit mode: null. The wizard does not load the team's tax settings, so its fields are
 * blank there, and writing "blank means the country default" replaced the real rate.
 */
export function onboardingTaxWrite(input: TaxWriteInput): TaxWrite | null {
  if (input.isEditMode) return null;
  const parsedRate = parseFloat((input.taxRatePercent ?? '').trim());
  return {
    tax_rate_percent: Number.isFinite(parsedRate) ? parsedRate : input.countryDefaults.tax_rate_percent,
    tax_label: (input.taxLabel ?? '').trim() || input.countryDefaults.tax_label,
    tax_inclusive: input.taxInclusive ?? input.countryDefaults.tax_inclusive,
  };
}

/** Step 1 can be saved. In edit mode the business name and address are not fields of this form, so neither is
 *  required. */
export function onboardingStep1Valid(input: {
  isEditMode: boolean;
  companyName: string;
  hasBusinessAddress: boolean;
  phone: string;
  website: string;
}): boolean {
  const website = input.website ?? '';
  return (
    (input.isEditMode || (input.companyName ?? '').trim().length >= 2) &&
    (input.isEditMode || input.hasBusinessAddress) &&
    (input.phone ?? '').trim().length >= 7 &&
    (website.trim() === '' || /^https?:\/\/.+/.test(website))
  );
}

/** The team's business address as one line, for the read-only copy in edit mode. Null when none is stored. */
export function teamAddressLine(address: TeamBusinessAddressWrite | null | undefined): string | null {
  if (!address) return null;
  const parts = [address.line1, address.line2, address.city, [address.region, address.postal_code].filter((p) => (p ?? '').trim()).join(' ')]
    .map((part) => (part ?? '').trim())
    .filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}
