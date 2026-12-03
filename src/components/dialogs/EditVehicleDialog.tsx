import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle, Loader2, MapPin, Users, Globe } from "lucide-react";
import { useTeam } from "@/contexts/TeamContext";
import { useMoney } from "@/hooks/useMoney";
import { useUserRole } from "@/hooks/useUserRole";
import { usePartners } from "@/hooks/usePartners";
import { MileageRateInput } from "@/components/vehicles/MileageRateInput";
import { parseMileageRate } from "@/lib/mileage";
import { supabase } from "@/integrations/supabase/client";
import { formatDistanceToNow } from "date-fns";

type ListingState = "listed" | "unlisted" | "hidden";


interface Vehicle {
  id: string;
  name: string;
  make: string;
  model: string;
  year: number;
  status: string;
  current_rate: number;
  license_plate?: string | null;
  vin?: string | null;
  color?: string | null;
  default_mileage_limit?: number | null;
  mileage_overage_rate?: number | null;
  unlimited_mileage?: boolean | null;
  location_id?: string | null;
  ownership_type?: string | null;
  partner_id?: string | null;
  split_type?: string | null;
  split_value?: number | null;
  marketplace_visible?: boolean | null;
  marketplace_unlisted?: boolean | null;
  body_type?: string | null;
}

const BODY_TYPE_OPTIONS = [
  { value: "supercar", label: "Supercar" },
  { value: "hypercar", label: "Hypercar" },
  { value: "sports-car", label: "Sports car" },
  { value: "grand-tourer", label: "Grand tourer" },
  { value: "convertible", label: "Convertible" },
  { value: "luxury-sedan", label: "Luxury sedan" },
  { value: "luxury-suv", label: "Luxury SUV" },
] as const;


interface EditVehicleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vehicle: Vehicle | null;
  onSave: (vehicleId: string, updates: Partial<Vehicle>, options?: { source?: string }) => Promise<boolean>;
}

export const EditVehicleDialog = ({ open, onOpenChange, vehicle, onSave }: EditVehicleDialogProps) => {
  const { locations, currentTeam } = useTeam();
  const { currency } = useMoney();
  const { role, hasRoleOrHigher } = useUserRole();

  const { partners } = usePartners();
  const activePartners = partners.filter((p) => p.is_active || p.id === vehicle?.partner_id);

  const [name, setName] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [licensePlate, setLicensePlate] = useState("");
  const [vin, setVin] = useState("");
  const [currentRate, setCurrentRate] = useState("");
  const [status, setStatus] = useState<string>("available");
  const [locationId, setLocationId] = useState<string>("");
  const [color, setColor] = useState("");
  const [bodyType, setBodyType] = useState<string>("none");
  const [defaultMileageLimit, setDefaultMileageLimit] = useState("");
  const [mileageOverageRate, setMileageOverageRate] = useState("");
  const [unlimitedMileage, setUnlimitedMileage] = useState(false);
  const [ownershipType, setOwnershipType] = useState<string>("owned");
  const [partnerId, setPartnerId] = useState<string>("none");
  const [splitType, setSplitType] = useState<string>("percentage");
  const [splitValue, setSplitValue] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastEditInfo, setLastEditInfo] = useState<string | null>(null);
  const [listingState, setListingState] = useState<ListingState>("listed");
  const [teamListingInfo, setTeamListingInfo] = useState<{ live: boolean; feeConfirmed: boolean } | null>(null);

  const initialListingState: ListingState = vehicle
    ? vehicle.marketplace_visible === false
      ? "hidden"
      : vehicle.marketplace_unlisted === true
        ? "unlisted"
        : "listed"
    : "listed";

  // Populate form when vehicle changes
  useEffect(() => {
    if (vehicle && open) {
      setName(vehicle.name || "");
      setMake(vehicle.make || "");
      setModel(vehicle.model || "");
      setYear(String(vehicle.year || ""));
      setLicensePlate(vehicle.license_plate || "");
      setVin(vehicle.vin || "");
      setCurrentRate(String(vehicle.current_rate || ""));
      setStatus(vehicle.status || "available");
      setLocationId(vehicle.location_id || "");
      setColor(vehicle.color || "");
      setBodyType(vehicle.body_type || "none");
      setDefaultMileageLimit(vehicle.default_mileage_limit != null ? String(vehicle.default_mileage_limit) : "");
      setMileageOverageRate(vehicle.mileage_overage_rate != null ? Number(vehicle.mileage_overage_rate).toFixed(2) : "");
      setUnlimitedMileage(vehicle.unlimited_mileage === true);
      setOwnershipType(vehicle.ownership_type || "owned");
      setPartnerId(vehicle.partner_id || "none");
      setSplitType(vehicle.split_type || "percentage");
      setSplitValue(vehicle.split_value != null ? String(vehicle.split_value) : "");
      setListingState(initialListingState);
      setError(null);

      // Fetch last edit info
      fetchLastEdit(vehicle.id);
    }
  }, [vehicle, open]);

  // Is the team's public booking site actually live?
  useEffect(() => {
    if (!open || !currentTeam?.id) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('teams')
        .select('marketplace_visible, marketplace_request_status, platform_fee_percent, platform_fee_confirmed_at')
        .eq('id', currentTeam.id)
        .maybeSingle();
      if (cancelled) return;
      const row = data as any;
      setTeamListingInfo({
        live: !!row?.marketplace_visible && row?.marketplace_request_status === 'approved',
        feeConfirmed: Number(row?.platform_fee_percent ?? 0) > 0 && !!row?.platform_fee_confirmed_at,
      });
    })();
    return () => { cancelled = true; };
  }, [open, currentTeam?.id]);



  const fetchLastEdit = async (vehicleId: string) => {
    const { data } = await supabase
      .from('vehicle_change_log' as any)
      .select('created_at, user_id, field_name')
      .eq('vehicle_id', vehicleId)
      .order('created_at', { ascending: false })
      .limit(1);

    if (data && data.length > 0) {
      const entry = data[0] as any;
      const timeAgo = formatDistanceToNow(new Date(entry.created_at), { addSuffix: true });
      setLastEditInfo(`Last edited ${timeAgo}`);
    } else {
      setLastEditInfo(null);
    }
  };

  // Role check
  const canEdit = hasRoleOrHigher('manager');
  if (!canEdit) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicle) return;
    setError(null);

    if (!name.trim() || !make.trim() || !model.trim() || !currentRate) {
      setError("Please fill in all required fields.");
      return;
    }
    if (parseMileageRate(mileageOverageRate) === undefined) {
      setError("Overage rate: enter an amount like 2.25, or leave it empty.");
      return;
    }

    setLoading(true);
    try {
      const updates: Record<string, any> = {};
      
      if (name !== vehicle.name) updates.name = name;
      if (make !== vehicle.make) updates.make = make;
      if (model !== vehicle.model) updates.model = model;
      const newYear = year ? parseInt(year) : null;
      if (newYear !== (vehicle.year ?? null)) updates.year = newYear;
      if ((licensePlate || null) !== (vehicle.license_plate || null)) updates.license_plate = licensePlate || null;
      if ((vin || null) !== (vehicle.vin || null)) updates.vin = vin || null;
      if (parseFloat(currentRate) !== vehicle.current_rate) updates.current_rate = parseFloat(currentRate);
      if (status !== vehicle.status) updates.status = status;
      if ((locationId || null) !== (vehicle.location_id || null)) updates.location_id = locationId || null;
      if ((color || null) !== (vehicle.color || null)) updates.color = color || null;
      const newBodyType = bodyType === "none" ? null : bodyType;
      if (newBodyType !== (vehicle.body_type || null)) updates.body_type = newBodyType;
      
      const newMileageLimit = defaultMileageLimit ? parseInt(defaultMileageLimit) : null;
      if (newMileageLimit !== (vehicle.default_mileage_limit ?? null)) updates.default_mileage_limit = newMileageLimit;
      
      const newOverageRate = parseMileageRate(mileageOverageRate) ?? null;
      if (newOverageRate !== (vehicle.mileage_overage_rate ?? null)) updates.mileage_overage_rate = newOverageRate;
      if (unlimitedMileage !== (vehicle.unlimited_mileage === true)) updates.unlimited_mileage = unlimitedMileage;

      // Ownership
      const newPartnerId = partnerId === "none" ? null : partnerId;
      const newOwnership = newPartnerId ? "partnered" : "owned";
      const newSplitValue = newPartnerId && splitValue ? parseFloat(splitValue) : null;
      const newSplitType = newPartnerId ? splitType : null;
      if (newOwnership !== (vehicle.ownership_type || "owned")) updates.ownership_type = newOwnership;
      if (newPartnerId !== (vehicle.partner_id ?? null)) updates.partner_id = newPartnerId;
      if (newSplitType !== (vehicle.split_type ?? null)) updates.split_type = newSplitType;
      if (newSplitValue !== (vehicle.split_value ?? null)) updates.split_value = newSplitValue;

      // Public booking site listing
      if (teamListingInfo?.live && listingState !== initialListingState) {
        const nextVisible = listingState !== "hidden";
        const nextUnlisted = listingState === "unlisted";
        if (nextVisible && !teamListingInfo.feeConfirmed) {
          setError("This vehicle can't be listed yet — your account rep still needs to confirm your platform fee. Reach out to support and we'll get it enabled.");
          setLoading(false);
          return;
        }
        if (nextVisible !== (vehicle.marketplace_visible !== false)) updates.marketplace_visible = nextVisible;
        if (nextUnlisted !== (vehicle.marketplace_unlisted === true)) updates.marketplace_unlisted = nextUnlisted;
        // Record that this is a deliberate choice so auto-publish never overrides it.
        updates.marketplace_visibility_set_by_tenant = new Date().toISOString();
      }



      if (Object.keys(updates).length === 0) {
        onOpenChange(false);
        return;
      }

      const success = await onSave(vehicle.id, updates);
      if (success) {
        onOpenChange(false);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to update vehicle.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px] max-h-[85vh] flex flex-col p-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b flex-shrink-0">
          <DialogTitle>Edit vehicle</DialogTitle>
          {lastEditInfo && (
            <p className="text-xs text-muted-foreground mt-1">{lastEditInfo}</p>
          )}
        </DialogHeader>

        <ScrollArea className="flex-1 overflow-y-auto">
          <form onSubmit={handleSubmit} id="edit-vehicle-form" className="px-6 py-4 space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-name">Vehicle name *</Label>
                <Input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-make">Make *</Label>
                <Input id="edit-make" value={make} onChange={(e) => setMake(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-model">Model *</Label>
                <Input id="edit-model" value={model} onChange={(e) => setModel(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-year">Year</Label>
                <Input id="edit-year" type="number" value={year} onChange={(e) => setYear(e.target.value)} min="1900" max={new Date().getFullYear() + 1} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-plate">License plate</Label>
                <Input id="edit-plate" value={licensePlate} onChange={(e) => setLicensePlate(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-vin">VIN</Label>
                <Input id="edit-vin" value={vin} onChange={(e) => setVin(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-rate">Daily rate ({currency}) *</Label>
                <Input id="edit-rate" type="number" value={currentRate} onChange={(e) => setCurrentRate(e.target.value)} required min="0" step="0.01" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-status">Status</Label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger id="edit-status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="available">Available</SelectItem>
                    <SelectItem value="booked">Booked</SelectItem>
                    <SelectItem value="maintenance">Maintenance</SelectItem>
                    <SelectItem value="retired">Retired</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-color">Color</Label>
                <Input id="edit-color" placeholder="e.g., Midnight Blue" value={color} onChange={(e) => setColor(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-body-type">Vehicle type</Label>
                <Select value={bodyType} onValueChange={setBodyType}>
                  <SelectTrigger id="edit-body-type"><SelectValue placeholder="Not set" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not set</SelectItem>
                    {BODY_TYPE_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2 flex items-center justify-between gap-3 rounded-lg border p-3">
                <div>
                  <Label htmlFor="edit-unlimited">Unlimited miles</Label>
                  <p className="text-xs text-muted-foreground">No allowance and no overage on new bookings of this car.</p>
                </div>
                <Switch id="edit-unlimited" checked={unlimitedMileage} onCheckedChange={setUnlimitedMileage} />
              </div>
              {!unlimitedMileage && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="edit-mileage">Included miles per day</Label>
                    <Input id="edit-mileage" type="number" value={defaultMileageLimit} onChange={(e) => setDefaultMileageLimit(e.target.value)} min="0" />
                  </div>
                  <div className="space-y-2 col-span-2">
                    <Label htmlFor="edit-overage">Overage rate per mile</Label>
                    <MileageRateInput id="edit-overage" value={mileageOverageRate} onChange={setMileageOverageRate} currency={currency} />
                  </div>
                </>
              )}
            </div>

            {/* Location */}
            <div className="space-y-2">
              <Label htmlFor="edit-location" className="flex items-center gap-2">
                <MapPin className="h-4 w-4" />
                Location
              </Label>
              <Select value={locationId} onValueChange={setLocationId}>
                <SelectTrigger id="edit-location"><SelectValue placeholder="Select location" /></SelectTrigger>
                <SelectContent>
                  {locations.map((loc) => (
                    <SelectItem key={loc.id} value={loc.id}>
                      {loc.name}{loc.is_default && " (Default)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Public booking site */}
            <div className="space-y-3 pt-2 border-t">
              <Label id="edit-listing-label" className="flex items-center gap-2">
                <Globe className="h-4 w-4" />
                Public booking site
              </Label>

              {teamListingInfo && !teamListingInfo.live ? (
                <p className="text-xs text-muted-foreground">
                  Your public booking site isn't live yet, so this vehicle isn't shown to renters online.
                </p>
              ) : (
                <>
                  <RadioGroup
                    aria-labelledby="edit-listing-label"
                    value={listingState}
                    onValueChange={(v) => setListingState(v as ListingState)}
                    className="space-y-2"
                  >
                    <div className="flex items-start gap-3 rounded-md border p-3">
                      <RadioGroupItem value="listed" id="listing-listed" className="mt-0.5" />
                      <div className="space-y-0.5">
                        <Label htmlFor="listing-listed" className="cursor-pointer">Listed</Label>
                        <p className="text-xs text-muted-foreground">Shown in your public lineup and bookable online.</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 rounded-md border p-3">
                      <RadioGroupItem value="unlisted" id="listing-unlisted" className="mt-0.5" />
                      <div className="space-y-0.5">
                        <Label htmlFor="listing-unlisted" className="cursor-pointer">Link only</Label>
                        <p className="text-xs text-muted-foreground">Hidden from the lineup, but anyone with the direct link can still book it.</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 rounded-md border p-3">
                      <RadioGroupItem value="hidden" id="listing-hidden" className="mt-0.5" />
                      <div className="space-y-0.5">
                        <Label htmlFor="listing-hidden" className="cursor-pointer">Hidden</Label>
                        <p className="text-xs text-muted-foreground">Removed from your public site entirely — direct links stop working too.</p>
                      </div>
                    </div>
                  </RadioGroup>
                  <p className="text-xs text-muted-foreground">
                    This only affects what renters see online. Your calendar, availability, existing reservations and
                    internal bookings are unchanged.
                  </p>
                </>
              )}
            </div>



            {/* Ownership */}
            <div role="group" aria-labelledby="edit-ownership-label" className="space-y-3 pt-2 border-t">
              <Label id="edit-ownership-label" className="flex items-center gap-2">
                <Users className="h-4 w-4" />
                Ownership
              </Label>
              <div className="space-y-2">
                <Label htmlFor="edit-partner" className="text-xs text-muted-foreground">Partner</Label>
                <Select value={partnerId} onValueChange={setPartnerId}>
                  <SelectTrigger id="edit-partner"><SelectValue placeholder="Owned by tenant" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Owned by tenant</SelectItem>
                    {activePartners.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.name}{!p.is_active && " (inactive)"}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Ownership changes apply to future completed bookings. Existing payouts are unchanged.
                </p>
              </div>
              {partnerId !== "none" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="edit-split-type" className="text-xs text-muted-foreground">Split type</Label>
                    <Select value={splitType} onValueChange={setSplitType}>
                      <SelectTrigger id="edit-split-type"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="percentage">Percent of net</SelectItem>
                        <SelectItem value="flat">Flat amount per day</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-split-value" className="text-xs text-muted-foreground">
                      {splitType === "percentage" ? "Partner Share (%)" : `Flat ${currency} / day`}
                    </Label>
                    <Input
                      id="edit-split-value"
                      type="number"
                      min="0"
                      max={splitType === "percentage" ? "100" : undefined}
                      step="0.01"
                      value={splitValue}
                      onChange={(e) => setSplitValue(e.target.value)}
                      placeholder={splitType === "percentage" ? "e.g., 40" : "e.g., 1500"}
                    />
                  </div>
                </div>
              )}
            </div>
          </form>
        </ScrollArea>

        <DialogFooter className="px-6 py-4 border-t flex-shrink-0 bg-background">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button type="submit" form="edit-vehicle-form" disabled={loading} className="min-h-[44px]">
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Saving...
              </>
            ) : (
              "Save Changes"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
