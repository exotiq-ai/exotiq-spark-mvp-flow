import { useState, useEffect, useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { Button } from "@/components/ui/button";
import { SettingSwitchRow } from "./SettingSwitchRow";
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
import { Link } from "react-router-dom";
import { Globe, Building2, Receipt, Save, Mail, Store } from "lucide-react";
import { describeError } from '@/lib/describeError';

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

  useEffect(() => {
    if (!currentTeam) return;
    setBusinessName(currentTeam.name || "");
    setCountry(currentTeam.country_code || "US");
    setCurrency(currentTeam.currency || "USD");
    setLocale(currentTeam.locale || "en-US");
    setTaxLabel(currentTeam.tax_label || "Tax");
    setTaxRate(String(currentTeam.tax_rate_percent ?? 0));
    setTaxInclusive(!!currentTeam.tax_inclusive);
    setVatNumber(currentTeam.vat_number || "");
    setAddress((currentTeam.business_address as BusinessAddress) || {});
    setSupportEmail(((currentTeam as any).support_email as string) || "");
    setSupportPhone(((currentTeam as any).support_phone as string) || "");
    setPickupAddress(((currentTeam as any).pickup_address as string) || "");
    setPickupInstructions(((currentTeam as any).pickup_instructions as string) || "");
    setMarketplaceListed(!!(currentTeam as any).marketplace_listed);

  }, [currentTeam]);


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

  const handleSave = async () => {
    if (!currentTeam || !canEdit) return;

    const trimmedName = businessName.trim();
    if (trimmedName.length < 2) {
      toast({
        title: "Business name required",
        description: "Please enter your business name (at least 2 characters).",
        variant: "destructive",
      });
      return;
    }

    const rate = parseFloat(taxRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      toast({
        title: "Invalid tax rate",
        description: "Tax rate must be between 0 and 100.",
        variant: "destructive",
      });
      return;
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
        return;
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
    } catch (err) {
      const msg = describeError(err);
      toast({
        title: "Could not save",
        description: msg,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };


  const previewAmount = useMemo(
    () => formatMoney(1234.56, { currency, locale, decimals: 2 }),
    [currency, locale],
  );

  if (!canEdit) {
    return (
      <Card className="p-6">
        <div className="text-sm text-muted-foreground">
          Only team owners or admins can change business profile settings.
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Business name */}
      <Card className="p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Business name</h3>
        </div>
        <p className="text-sm text-muted-foreground -mt-2">
          Shown to customers on receipts, invoices, and your public marketplace
          listing. Changing this updates your storefront URL as well, unless
          you're already live on the marketplace.
        </p>
        <div className="space-y-2">
          <Label htmlFor="business-name">Business name</Label>
          <Input
            id="business-name"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            placeholder="Your rental company name"
            maxLength={120}
          />
        </div>
      </Card>

      {/* Region & currency */}

      <Card className="p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Globe className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Region & currency</h3>
        </div>
        <p className="text-sm text-muted-foreground -mt-2">
          Selecting a country pre-fills currency, number formatting, and tax
          defaults. Each value remains individually editable.
        </p>

        <div className="grid gap-4 md:grid-cols-2">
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

          <div className="space-y-2">
            <Label htmlFor="business-currency">Currency code</Label>
            <Input
              id="business-currency"
              aria-describedby="business-currency-hint"
              value={currency}
              onChange={(e) => setCurrency(e.target.value.toUpperCase().slice(0, 3))}
              maxLength={3}
            />
            <p id="business-currency-hint" className="text-xs text-muted-foreground">
              Three letters, for example USD, GBP or EUR.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="business-locale">Number and date format</Label>
            <Input
              id="business-locale"
              aria-describedby="business-locale-hint"
              value={locale}
              onChange={(e) => setLocale(e.target.value)}
              placeholder="en-US"
            />
            <p id="business-locale-hint" className="text-xs text-muted-foreground">
              A language and region code, for example en-US or en-GB. The preview shows the result.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium leading-none">Preview</p>
            <div className="h-10 px-3 flex items-center rounded-md border bg-muted/30 text-sm tabular-nums" aria-live="polite">
              {previewAmount}
            </div>
          </div>
        </div>
      </Card>

      {/* Tax / VAT */}
      <Card className="p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Receipt className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Tax & VAT</h3>
        </div>
        <p className="text-sm text-muted-foreground -mt-2">
          Applied to booking totals. Set the rate to 0 to disable tax lines on
          bookings and receipts.
        </p>

        <div className="grid gap-4 md:grid-cols-2">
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
          <SettingSwitchRow
            id="business-tax-inclusive"
            className="md:col-span-2 rounded-md border p-3"
            label={<>Rates quoted include {taxLabel.toLowerCase()}</>}
            description="On — daily rate is treated as gross (UK / EU pattern). Off — tax is added on top (US pattern)."
            checked={taxInclusive}
            onCheckedChange={setTaxInclusive}
          />
          <div className="md:col-span-2 space-y-2">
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
        </div>
      </Card>

      {/* Business address (used on VAT invoices) */}
      <Card className="p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Business address</h3>
        </div>
        <p className="text-sm text-muted-foreground -mt-2">
          Printed on tax invoices and receipts.
        </p>

        <div className="grid gap-4 md:grid-cols-2">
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
            <Label htmlFor="business-address-region">State / Region</Label>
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
        </div>
      </Card>

      {/* Support email — Reply-To for renter booking emails */}
      <Card className="p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Mail className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Renter contact & pickup</h3>
        </div>
        <p className="text-sm text-muted-foreground -mt-2">
          Shown to renters on booking confirmations and receipts. Leave the
          support email blank to use exotiq support. Booking emails are always
          sent from <span className="font-mono">bookings@exotiq.rent</span>;
          only the reply address changes.
        </p>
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
      </Card>

      {/* Default pickup deposit — same stored value as Team → Settings */}
      <Card className="p-6 border-dashed">
        <p className="font-medium">Default deposit has moved</p>
        <p className="text-sm text-muted-foreground mt-1">
          Set the team default deposit and each car's deposit in{" "}
          <Link to="/dashboard/fleet?tab=pricing" className="text-primary underline underline-offset-2">Fleet → Pricing</Link>.
        </p>
      </Card>



      {/* Drive Exotiq marketplace listing */}
      <Card className="p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Store className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-lg font-semibold">Drive Exotiq marketplace</h3>
        </div>
        <SettingSwitchRow
          id="business-marketplace-listed"
          className="rounded-md border p-3"
          label="List my fleet on Drive Exotiq"
          description="Your cars will appear on the Drive Exotiq marketplace alongside other operators once it launches. Renters still book directly with you; nothing about your storefront, pricing or payouts changes."
          checked={marketplaceListed}
          onCheckedChange={setMarketplaceListed}
        />
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={saving} className="w-full gap-2 sm:w-auto">
          <Save className="h-4 w-4" aria-hidden="true" />
          {saving ? "Saving…" : "Save business profile"}
        </Button>
      </div>
    </div>
  );
};
