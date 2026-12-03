import { useState, useEffect, useMemo, useCallback } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { Button } from "@/components/ui/button";
import { SettingSwitchRow } from "./SettingSwitchRow";
import { SettingsBlock, SettingsNotice, SettingsSaveBar, SettingsSection } from "./SettingsSection";
import { onSubmitKey } from "@/lib/submitOnEnter";
import { GuardedLink } from "./GuardedLink";
import { useReportUnsavedChanges } from "./UnsavedChangesContext";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTeam } from "@/contexts/TeamContext";
import { useUserRole } from "@/hooks/useUserRole";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import {
  SUPPORTED_COUNTRIES,
  getCountryDefaults,
} from "@/lib/countryDefaults";
import { formatMoney } from "@/lib/format";
import { describeError } from '@/lib/describeError';
import { CompanyLogoUpload } from "@/components/shared/CompanyLogoUpload";
import { currencyOptions, localeOptions } from "@/lib/businessRegionOptions";
import { hasUnsavedChanges } from "@/lib/unsavedChanges";

interface BusinessAddress {
  line1?: string;
  line2?: string;
  city?: string;
  region?: string;
  postal_code?: string;
}

export const BusinessProfileSection = () => {
  const { currentTeam, refreshTeam } = useTeam();
  const { isOwner, isAdmin } = useUserRole();
  const { toast } = useToast();

  const canEdit = isOwner || isAdmin;

  // Form state — initialised from team
  const [businessName, setBusinessName] = useState("");
  const [country, setCountry] = useState("US");
  const [currency, setCurrency] = useState("USD");
  const [locale, setLocale] = useState("en-US");
  const [taxLabel, setTaxLabel] = useState("Tax");
  const [taxRate, setTaxRate] = useState<string>("0");
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [vatNumber, setVatNumber] = useState("");
  const [address, setAddress] = useState<BusinessAddress>({});
  const [supportEmail, setSupportEmail] = useState("");
  const [supportPhone, setSupportPhone] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [pickupInstructions, setPickupInstructions] = useState("");
  const [marketplaceListed, setMarketplaceListed] = useState(false);

  const [saving, setSaving] = useState(false);

  // The form as loaded from the team, for "Unsaved changes": this page is written only by its Save button.
  const savedForm = useMemo(() => {
    if (!currentTeam) return null;
    return {
      businessName: currentTeam.name || "",
      country: currentTeam.country_code || "US",
      currency: currentTeam.currency || "USD",
      locale: currentTeam.locale || "en-US",
      taxLabel: currentTeam.tax_label || "Tax",
      taxRate: String(currentTeam.tax_rate_percent ?? 0),
      taxInclusive: !!currentTeam.tax_inclusive,
      vatNumber: currentTeam.vat_number || "",
      address: (currentTeam.business_address as BusinessAddress) || {},
      supportEmail: ((currentTeam as any).support_email as string) || "",
      supportPhone: ((currentTeam as any).support_phone as string) || "",
      pickupAddress: ((currentTeam as any).pickup_address as string) || "",
      pickupInstructions: ((currentTeam as any).pickup_instructions as string) || "",
      marketplaceListed: !!(currentTeam as any).marketplace_listed,
    };
  }, [currentTeam]);

  // Puts the form back to what is stored: on load, after a save, and on "Discard".
  const resetForm = useCallback(() => {
    if (!savedForm) return;
    setBusinessName(savedForm.businessName);
    setCountry(savedForm.country);
    setCurrency(savedForm.currency);
    setLocale(savedForm.locale);
    setTaxLabel(savedForm.taxLabel);
    setTaxRate(savedForm.taxRate);
    setTaxInclusive(savedForm.taxInclusive);
    setVatNumber(savedForm.vatNumber);
    setAddress(savedForm.address);
    setSupportEmail(savedForm.supportEmail);
    setSupportPhone(savedForm.supportPhone);
    setPickupAddress(savedForm.pickupAddress);
    setPickupInstructions(savedForm.pickupInstructions);
    setMarketplaceListed(savedForm.marketplaceListed);
  }, [savedForm]);

  useEffect(() => {
    resetForm();
  }, [resetForm]);

  const currentForm = {
    businessName,
    country,
    currency,
    locale,
    taxLabel,
    taxRate,
    taxInclusive,
    vatNumber,
    address,
    supportEmail,
    supportPhone,
    pickupAddress,
    pickupInstructions,
    marketplaceListed,
  };
  type BusinessForm = typeof currentForm;
  const unsaved = hasUnsavedChanges(savedForm, currentForm);

  // A draft left behind by the sidebar or the phone bar (which cannot ask first) is put back on return.
  const restoreForm = (draft: BusinessForm) => {
    setBusinessName(draft.businessName);
    setCountry(draft.country);
    setCurrency(draft.currency);
    setLocale(draft.locale);
    setTaxLabel(draft.taxLabel);
    setTaxRate(draft.taxRate);
    setTaxInclusive(draft.taxInclusive);
    setVatNumber(draft.vatNumber);
    setAddress(draft.address ?? {});
    setSupportEmail(draft.supportEmail);
    setSupportPhone(draft.supportPhone);
    setPickupAddress(draft.pickupAddress);
    setPickupInstructions(draft.pickupInstructions);
    setMarketplaceListed(draft.marketplaceListed);
  };


  const countryDef = useMemo(() => getCountryDefaults(country), [country]);

  // When country changes, prefill the derived defaults (user can still override)
  const handleCountryChange = (next: string) => {
    setCountry(next);
    const def = getCountryDefaults(next);
    setCurrency(def.currency);
    setLocale(def.locale);
    setTaxLabel(def.tax_label);
    setTaxRate(String(def.tax_rate_percent));
    setTaxInclusive(def.tax_inclusive);
  };

  // Resolves true when the profile was saved (the leave question waits on it).
  const handleSave = async (): Promise<boolean> => {
    if (!currentTeam || !canEdit) return false;

    const trimmedName = businessName.trim();
    if (trimmedName.length < 2) {
      toast({
        title: "Business name required",
        description: "Please enter your business name (at least 2 characters).",
        variant: "destructive",
      });
      return false;
    }

    const rate = parseFloat(taxRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      toast({
        title: "Invalid tax rate",
        description: "Tax rate must be between 0 and 100.",
        variant: "destructive",
      });
      return false;
    }

    const trimmedSupport = supportEmail.trim();
    if (trimmedSupport) {
      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedSupport) && trimmedSupport.length <= 255;
      if (!emailOk) {
        toast({
          title: "Invalid support email",
          description: "Enter a valid email address, or leave blank to use exotiq support.",
          variant: "destructive",
        });
        return false;
      }
    }

    setSaving(true);
    try {
      // Rename via RPC (handles slug regen when safe)
      if (trimmedName !== (currentTeam.name ?? "").trim()) {
        const { error: renameErr } = await supabase.rpc("rename_team", {
          _team_id: currentTeam.id,
          _new_name: trimmedName,
        });
        if (renameErr) throw renameErr;
      }

      // Keep the owner's profiles.company_name aligned with the business name on every save, not only on a
      // rename: this page is now the only place the name is edited (My Account shows it read-only), and the
      // daily brief, the dashboard welcome and the role-change email still read the profile copy. Saving here
      // also repairs a different name typed into My Account before that field was removed.
      const { error: companyNameErr } = await supabase
        .from("profiles")
        .update({ company_name: trimmedName })
        .eq("id", currentTeam.owner_id);
      if (companyNameErr) {
        console.warn("[BusinessProfile] company_name sync failed", describeError(companyNameErr));
      }

      const { error } = await supabase
        .from("teams")
        .update({
          country_code: country.toUpperCase(),
          currency: currency.toUpperCase(),
          locale,
          tax_label: taxLabel.trim() || "Tax",
          tax_rate_percent: rate,
          tax_inclusive: taxInclusive,
          vat_number: vatNumber.trim() || null,
          business_address: address as any,
          support_email: trimmedSupport || null,
          support_phone: supportPhone.trim() || null,
          pickup_address: pickupAddress.trim() || null,
          // Plain text only — never rendered as HTML/markdown downstream
          pickup_instructions:
            pickupInstructions.replace(/[<>]/g, "").trim() || null,
          marketplace_listed: marketplaceListed,

        } as any)
        .eq("id", currentTeam.id);

      if (error) throw error;

      await refreshTeam();
      toast({
        title: "Business profile saved",
        description: `Business name, currency, ${taxLabel.toLowerCase()} settings, and address updated.`,
      });
      return true;
    } catch (err) {
      const msg = describeError(err);
      toast({
        title: "Could not save",
        description: msg,
        variant: "destructive",
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Switching section or leaving with edits on the form asks first (Save / Discard / Keep editing); a way out
  // that cannot ask keeps the edits as a draft for this tab.
  useReportUnsavedChanges<BusinessForm>(unsaved, {
    label: "Business",
    save: handleSave,
    draft: {
      key: canEdit && currentTeam ? `business:${currentTeam.id}` : null,
      value: currentForm,
      ready: savedForm !== null,
      restore: restoreForm,
      differs: (draft) => hasUnsavedChanges(savedForm, draft),
    },
  });


  const previewAmount = useMemo(
    () => formatMoney(1234.56, { currency, locale, decimals: 2 }),
    [currency, locale],
  );

  if (!canEdit) {
    return (
      <SettingsNotice>
        <div className="text-sm text-muted-foreground">
          Only team owners or admins can change business profile settings.
        </div>
      </SettingsNotice>
    );
  }

  return (
    // While the form is dirty the save bar is fixed over the bottom of the screen: the padding keeps the last
    // field clear of it. Enter in a one-line field saves, as in any form.
    <div className={unsaved ? "space-y-8 pb-40 md:pb-24" : "space-y-8"} onKeyDown={onSubmitKey(() => {
        if (unsaved && !saving) void handleSave();
      })}
    >
      {/* Name and logo: what customers see. The section is not titled with the name of its own field. */}
      <SettingsSection
        title="Name and logo"
        description="Shown to customers on receipts, invoices, and your public marketplace listing."
      >
        <SettingsBlock className="space-y-2">
          <Label htmlFor="business-name">Business name</Label>
          <Input
            id="business-name"
            aria-describedby="business-name-hint"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            placeholder="Your rental company name"
            maxLength={120}
          />
          <p id="business-name-hint" className="text-xs text-muted-foreground">
            Changing this updates your storefront URL as well, unless you're already live on the marketplace.
          </p>
        </SettingsBlock>
        {/* The logo is the team's (teams.logo_url), so it is set here by an owner or admin, not in My Account. */}
        <SettingsBlock>
          <CompanyLogoUpload label="Company logo" />
        </SettingsBlock>
      </SettingsSection>

      {/* Region & currency */}
      <SettingsSection
        title="Region & currency"
        description="Selecting a country pre-fills currency, number formatting, and tax defaults. Each value remains individually editable."
      >
        <SettingsBlock className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="business-country">Country</Label>
            <Select value={country} onValueChange={handleCountryChange}>
              <SelectTrigger id="business-country">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SUPPORTED_COUNTRIES.map((c) => (
                  <SelectItem key={c.country_code} value={c.country_code}>
                    {c.country_name} ({c.country_code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Choices, not codes to type. A value already stored on the team that is not on the list stays
              a choice (see businessRegionOptions), so opening and saving this form never changes it. */}
          <div className="space-y-2">
            <Label htmlFor="business-currency">Currency</Label>
            <Select value={currency} onValueChange={setCurrency}>
              <SelectTrigger id="business-currency">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {currencyOptions(currency).map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="business-locale">Number and date format</Label>
            <Select value={locale} onValueChange={setLocale}>
              <SelectTrigger id="business-locale">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {localeOptions(locale).map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* The same label element as its neighbours (an inline <label> sits on the line box, a block <p> did not,
              so "Preview" stood 5 px higher), labelling an <output>, which is a polite live region of its own. */}
          <div className="space-y-2">
            <Label htmlFor="business-preview">Preview</Label>
            <output id="business-preview" className="h-10 flex items-center text-sm font-medium tabular-nums">
              {previewAmount}
            </output>
          </div>
        </SettingsBlock>
      </SettingsSection>

      {/* Tax / VAT */}
      <SettingsSection
        title="Tax & VAT"
        description="Applied to booking totals. Set the rate to 0 to disable tax lines on bookings and receipts."
      >
        <SettingsBlock className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="business-tax-label">Tax label</Label>
            <Input
            id="business-tax-label"
              value={taxLabel}
              onChange={(e) => setTaxLabel(e.target.value)}
              placeholder="Tax / VAT / GST"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="business-tax-rate">Tax rate (%)</Label>
            <Input
            id="business-tax-rate"
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={taxRate}
              onChange={(e) => setTaxRate(e.target.value)}
            />
          </div>
        </SettingsBlock>
        <SettingSwitchRow
          id="business-tax-inclusive"
          label={<>Rates quoted include {taxLabel.toLowerCase()}</>}
          description="On — daily rate is treated as gross (UK / EU pattern). Off — tax is added on top (US pattern)."
          checked={taxInclusive}
          onCheckedChange={setTaxInclusive}
        />
        <SettingsBlock>
          <div className="space-y-2">
            <Label htmlFor="business-tax-id">
              {countryDef.tax_id_label || "Tax registration number"}{" "}
              <span className="text-xs text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="business-tax-id"
              value={vatNumber}
              onChange={(e) => setVatNumber(e.target.value)}
              placeholder={
                country === "GB"
                  ? "GB123456789"
                  : country === "AU"
                  ? "12 345 678 901"
                  : ""
              }
            />
          </div>
        </SettingsBlock>
      </SettingsSection>

      {/* Business address (used on VAT invoices) */}
      <SettingsSection title="Business address" description="Printed on tax invoices and receipts.">
        <SettingsBlock className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2 space-y-2">
            <Label htmlFor="business-address-line1">Address line 1</Label>
            <Input
            id="business-address-line1"
              value={address.line1 || ""}
              onChange={(e) => setAddress({ ...address, line1: e.target.value })}
            />
          </div>
          <div className="md:col-span-2 space-y-2">
            <Label htmlFor="business-address-line2">Address line 2</Label>
            <Input
            id="business-address-line2"
              value={address.line2 || ""}
              onChange={(e) => setAddress({ ...address, line2: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="business-address-city">City</Label>
            <Input
            id="business-address-city"
              value={address.city || ""}
              onChange={(e) => setAddress({ ...address, city: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="business-address-region">State / region</Label>
            <Input
            id="business-address-region"
              value={address.region || ""}
              onChange={(e) =>
                setAddress({ ...address, region: e.target.value })
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="business-address-postal">Postal code</Label>
            <Input
            id="business-address-postal"
              value={address.postal_code || ""}
              onChange={(e) =>
                setAddress({ ...address, postal_code: e.target.value })
              }
            />
          </div>
        </SettingsBlock>
      </SettingsSection>

      {/* Support email — Reply-To for renter booking emails */}
      <SettingsSection
        title="Renter contact & pickup"
        description={
          <>
            Shown to renters on booking confirmations and receipts. Leave the
            support email blank to use exotiq support. Booking emails are always
            sent from <span className="font-mono">bookings@exotiq.rent</span>;
            only the reply address changes.
          </>
        }
      >
        <SettingsBlock className="space-y-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="business-support-email">Support email</Label>
            <Input
            id="business-support-email"
              type="email"
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              placeholder="support@yourcompany.com"
              maxLength={255}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="business-support-phone">Support phone</Label>
            <Input
            id="business-support-phone"
              type="tel"
              value={supportPhone}
              onChange={(e) => setSupportPhone(e.target.value)}
              placeholder="+1 (555) 010-1234"
              maxLength={40}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="business-pickup-address">Default pickup address</Label>
          <Input
            id="business-pickup-address"
            value={pickupAddress}
            onChange={(e) => setPickupAddress(e.target.value)}
            placeholder="123 Bayshore Blvd, Tampa, FL 33606"
            maxLength={300}
          />
          <p className="text-xs text-muted-foreground">
            Optional fallback — only used when a vehicle has no location assigned.
            Vehicles with a location always use that location's address, so most
            operators can leave this blank.
          </p>

        </div>
        <div className="space-y-2">
          <Label htmlFor="business-pickup-instructions">Pickup instructions</Label>
          <Textarea
            id="business-pickup-instructions"
            value={pickupInstructions}
            onChange={(e) => setPickupInstructions(e.target.value)}
            placeholder="Park in the visitor lot and text us on arrival. Bring your driver's licence."
            maxLength={1000}
            rows={4}
          />
          <p className="text-xs text-muted-foreground">
            Plain text only — shown exactly as typed on the renter's
            confirmation.
          </p>
        </div>
        </SettingsBlock>
      </SettingsSection>

      {/* The default deposit lives in Fleet → Pricing: one quiet line, not a section with a title of its own. */}
      <p className="text-sm text-muted-foreground">
        Deposits are set in{" "}
        <GuardedLink to="/dashboard/fleet?tab=pricing" className="link-hit text-primary-text underline underline-offset-2">
          Fleet → Pricing
        </GuardedLink>
        .
      </p>

      {/* Drive Exotiq marketplace listing */}
      <SettingsSection title="Drive Exotiq marketplace">
        <SettingSwitchRow
          id="business-marketplace-listed"
          label="List my fleet on Drive Exotiq"
          description="Your cars will appear on the Drive Exotiq marketplace alongside other operators once it launches. Renters still book directly with you; nothing about your storefront, pricing or payouts changes."
          checked={marketplaceListed}
          onCheckedChange={setMarketplaceListed}
        />
      </SettingsSection>

      {/* Save: in view only while something differs from what is stored, wherever the operator is in this long
          form. Nothing to save, no button. */}
      <SettingsSaveBar
        unsaved={unsaved}
        saving={saving}
        onSave={() => void handleSave()}
        onDiscard={resetForm}
        saveLabel="Save business profile"
      />
    </div>
  );
};
