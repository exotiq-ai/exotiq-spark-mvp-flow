import { useState, useEffect, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Calendar as CalendarIcon, User, MapPin, Loader2, AlertCircle, Sparkles, UserPlus, ChevronDown, Check, DollarSign, Clock, Info } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { TimeInput } from '@/components/ui/time-input';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { TablesInsert, Tables } from '@/integrations/supabase/types';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { validators, validateForm } from '@/lib/validation';
import { toast } from '@/hooks/use-toast';
import { useRateAdvice } from '@/hooks/useRateAdvice';
import { niceDay, niceRange } from '@/lib/motoriq/format';
import { useTeam } from '@/contexts/TeamContext';
import { useMoney } from '@/hooks/useMoney';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { calculateBookingTotal, calculateRentalDays, getRateForDuration, getAvailableDurations, getDurationLabel, getGasFeeForTeam, type RentalDurationType } from '@/lib/pricingUtils';
import { isBlockingBooking, getVehicleAvailabilityState, type VehicleAvailabilityState } from '@/lib/conflictDetection';
import { useWorkOrders } from '@/hooks/useWorkOrders';
import { useVehicleBlockedDates } from '@/hooks/useVehicleBlockedDates';
import { useLocationFilteredFleet } from '@/hooks/useLocationFilteredFleet';
import { Switch } from '@/components/ui/switch';
import { useTeamGasFeeSettings } from '@/hooks/useTeamGasFeeSettings';
import { PaymentDueGuard } from '@/components/guards/PaymentDueGuard';

interface NewBookingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vehicles: Tables<'vehicles'>[];
  onSubmit: (booking: Omit<TablesInsert<"bookings">, 'user_id'>) => Promise<void>;
  prefillCustomer?: { id: string; name: string; email?: string; phone?: string };
}

export const NewBookingDialog = ({
  open,
  onOpenChange,
  vehicles,
  onSubmit,
  prefillCustomer,
}: NewBookingDialogProps) => {
  const { selectedLocationId, currentLocation, locations, currentTeam } = useTeam();
  const { currency, money } = useMoney();
  const { bookings: allBookings } = useLocationFilteredFleet();
  const { activeOrders: activeWorkOrders } = useWorkOrders();
  const { blocks: blockedDates } = useVehicleBlockedDates();
  const gasFeeSettings = useTeamGasFeeSettings();
  const teamGasFee = getGasFeeForTeam(gasFeeSettings.gasFeeAmount);
  
  const [vehicleId, setVehicleId] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('new');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [startDate, setStartDate] = useState<Date | undefined>();
  const [startTime, setStartTime] = useState('09:00');
  const [endDate, setEndDate] = useState<Date | undefined>();
  const [endTime, setEndTime] = useState('09:00');
  const [endDateManuallySet, setEndDateManuallySet] = useState(false);
  const [pickupLocationId, setPickupLocationId] = useState('');
  const [pickupLocationText, setPickupLocationText] = useState('');
  const [dropoffLocation, setDropoffLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customers, setCustomers] = useState<Tables<'customers'>[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [aiExpanded, setAiExpanded] = useState(false);
  const [useDateRates, setUseDateRates] = useState(true);
  const [dateQuote, setDateQuote] = useState<{ nights: number; total: number; average: number; has_overrides: boolean; breakdown: Array<{ date: string; rate: number; source: string }> } | null>(null);
  const [discountExpanded, setDiscountExpanded] = useState(false);
  const [discountAmount, setDiscountAmount] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [gasFeeWaived, setGasFeeWaived] = useState(!gasFeeSettings.gasFeeDefaultOn);
  const [durationType, setDurationType] = useState<RentalDurationType>('daily');
  // Fetch existing customers when dialog opens
  useEffect(() => {
    if (open) {
      fetchCustomers();
    }
  }, [open, currentTeam?.id]);

  // Prefill customer data when provided (e.g. from CRM)
  useEffect(() => {
    if (open && prefillCustomer) {
      setSelectedCustomerId(prefillCustomer.id);
      setCustomerName(prefillCustomer.name);
      setCustomerEmail(prefillCustomer.email || '');
      setCustomerPhone(prefillCustomer.phone || '');
    }
  }, [open, prefillCustomer]);

  const fetchCustomers = async () => {
    setLoadingCustomers(true);
    try {
      let query = supabase
        .from('customers')
        .select('*')
        .order('full_name', { ascending: true });
      
      if (currentTeam?.id) {
        query = query.eq('team_id', currentTeam.id);
      }
      
      const { data, error } = await query;
      if (!error && data) {
        setCustomers(data);
      }
    } catch (err) {
      console.error('Error fetching customers:', err);
    } finally {
      setLoadingCustomers(false);
    }
  };

  // Handle customer selection
  const handleCustomerSelect = (customerId: string) => {
    setSelectedCustomerId(customerId);
    
    if (customerId === 'new') {
      // Clear fields for new customer
      setCustomerName('');
      setCustomerEmail('');
      setCustomerPhone('');
    } else {
      // Auto-fill from existing customer
      const customer = customers.find(c => c.id === customerId);
      if (customer) {
        setCustomerName(customer.full_name);
        setCustomerEmail(customer.email || '');
        setCustomerPhone(customer.phone || '');
      }
    }
  };

  // Helper to combine date + time into ISO string
  const combineDateAndTime = (date: Date | undefined, time: string): string => {
    if (!date) return '';
    const [hours, minutes] = time.split(':').map(Number);
    const combined = new Date(date);
    combined.setHours(hours, minutes, 0, 0);
    return combined.toISOString();
  };

  const startDateTimeStr = combineDateAndTime(startDate, startTime);
  const endDateTimeStr = combineDateAndTime(endDate, endTime);

  const selectedVehicle = vehicles.find(v => v.id === vehicleId);
  const rateAdvice = useRateAdvice(selectedVehicle?.id, startDateTimeStr, endDateTimeStr);

  // The nightly price for the chosen dates comes from the database function (one source of truth for date-specific rates).
  const tierRateForQuote = selectedVehicle
    ? getRateForDuration(durationType, Number(selectedVehicle.current_rate), (selectedVehicle as any).rate_3hr, (selectedVehicle as any).rate_6hr, (selectedVehicle as any).rate_multiday)
    : null;
  const quotable = durationType === 'daily' || durationType === 'multiday';
  useEffect(() => {
    setDateQuote(null);
    if (!selectedVehicle || !startDate || !endDate || !quotable || !startDateTimeStr || !endDateTimeStr) return;
    let alive = true;
    (supabase as any)
      .rpc('quote_nightly', { p_vehicle_id: selectedVehicle.id, p_start: startDateTimeStr, p_end: endDateTimeStr, p_tz: null, p_base_rate: tierRateForQuote })
      .then(({ data, error }: { data: any; error: unknown }) => {
        if (!alive || error || !data || data.error || !(Number(data.nights) > 0)) return;
        setDateQuote({ nights: Number(data.nights), total: Number(data.total), average: Number(data.average), has_overrides: !!data.has_overrides, breakdown: data.breakdown ?? [] });
      });
    return () => { alive = false; };
  }, [selectedVehicle?.id, startDateTimeStr, endDateTimeStr, quotable, tierRateForQuote]);

  /** The nightly rates this booking was priced with, for the record; null when there is no quote for these nights. */
  const buildRateBreakdown = (billedDays: number) => {
    if (!quotable || !dateQuote || dateQuote.nights !== billedDays) return null;
    const applied = useDateRates && dateQuote.has_overrides;
    return {
      version: 1,
      origin: 'command_center',
      applied_date_rates: applied,
      nights: dateQuote.breakdown.map((d) => (applied ? { date: d.date, rate: Number(d.rate), source: d.source } : { date: d.date, rate: Number(tierRateForQuote), source: 'base' })),
    };
  };

  /** The daily rate this booking is priced at: date rates (spread over the days billed) when they apply, else the tier or base rate. */
  const resolveBookingRate = (): number => {
    const tier = getRateForDuration(durationType, Number(selectedVehicle?.current_rate), (selectedVehicle as any)?.rate_3hr, (selectedVehicle as any)?.rate_6hr, (selectedVehicle as any)?.rate_multiday);
    if (!quotable || !useDateRates || !dateQuote?.has_overrides) return tier;
    const billedDays = calculateRentalDays(startDateTimeStr, endDateTimeStr);
    return billedDays > 0 ? dateQuote.total / billedDays : tier;
  };

  // Unified availability: booking overlap + out-of-service work orders + vehicle status
  const vehicleAvailability = useMemo(() => {
    const out: Record<string, VehicleAvailabilityState> = {};
    if (!startDate || !endDate) return out;
    const start = new Date(startDateTimeStr);
    const end = new Date(endDateTimeStr);
    vehicles.forEach(v => {
      out[v.id] = getVehicleAvailabilityState({
        vehicle: { id: v.id, status: (v as any).status ?? null },
        window: { start, end },
        bookings: allBookings as any,
        workOrders: activeWorkOrders as any,
        blockedDates: blockedDates as any,
      });
    });
    return out;
  }, [startDate, endDate, startDateTimeStr, endDateTimeStr, vehicles, allBookings, activeWorkOrders, blockedDates]);
  
  // Auto-set pickup location when dialog opens
  const effectivePickupLocationId = pickupLocationId || (selectedLocationId !== 'all' ? selectedLocationId : locations[0]?.id || '');
  const effectivePickupLocation = locations.find(l => l.id === effectivePickupLocationId);
  const pickupLocationName = effectivePickupLocation?.name || pickupLocationText;

  const handleSubmit = async () => {
    setError(null);

    // Validate form
    const validation = validateForm([
      () => validators.required(vehicleId, 'Vehicle'),
      () => validators.required(customerName, 'Customer name'),
      () => validators.required(startDateTimeStr, 'Start date'),
      () => validators.required(endDateTimeStr, 'End date'),
      () => validators.required(pickupLocationName, 'Pickup location'),
      () => validators.dateRange(startDateTimeStr, endDateTimeStr),
      () => customerEmail ? validators.email(customerEmail) : { isValid: true },
      () => customerPhone ? validators.phone(customerPhone) : { isValid: true },
    ]);

    if (!validation.isValid) {
      setError(validation.errors[0]);
      return;
    }

    const selectedVehicle = vehicles.find(v => v.id === vehicleId);
    if (!selectedVehicle) {
      setError('Selected vehicle not found');
      return;
    }

    const availability = getVehicleAvailabilityState({
      vehicle: { id: selectedVehicle.id, status: (selectedVehicle as any).status ?? null },
      window: { start: new Date(startDateTimeStr), end: new Date(endDateTimeStr) },
      bookings: allBookings as any,
      workOrders: activeWorkOrders as any,
      blockedDates: blockedDates as any,
    });
    if (!availability.available) {
      if (availability.reason === 'out_of_service' || availability.reason === 'maintenance_status') {
        setError(`This vehicle is Out of Service${availability.detail ? ` (${availability.detail})` : ''} and cannot be booked. Clear the work order or pick another vehicle.`);
      } else if (availability.reason === 'blocked') {
        setError(`These dates are blocked for this vehicle${availability.detail ? ` (${availability.detail})` : ''}. Remove the block from the vehicle's Block dates menu or pick another vehicle.`);
      } else if (availability.reason === 'retired') {
        setError('This vehicle is retired and cannot be booked.');
      } else {
        setError('This vehicle is already booked for the selected dates. Choose different dates or another vehicle.');
      }
      return;
    }

    setLoading(true);

    try {
      const effectiveRate = resolveBookingRate();

      const pricing = calculateBookingTotal({
        startDate: new Date(startDateTimeStr),
        endDate: new Date(endDateTimeStr),
        dailyRate: effectiveRate,
        discountAmount: Number(discountAmount) || 0,
        gasFee: gasFeeSettings.gasFeeEnabled ? teamGasFee : 0,
        gasFeeWaived,
        durationType,
      });

      await onSubmit({
        vehicle_id: vehicleId,
        customer_name: customerName,
        customer_email: customerEmail || null,
        customer_phone: customerPhone || null,
        customer_id: selectedCustomerId !== 'new' ? selectedCustomerId : null,
        start_date: startDateTimeStr,
        end_date: endDateTimeStr,
        pickup_location: pickupLocationName,
        pickup_location_id: effectivePickupLocationId || null,
        dropoff_location: dropoffLocation || null,
        daily_rate: effectiveRate,
        rate_breakdown: buildRateBreakdown(pricing.rentalDays),
        total_value: pricing.grandTotal,
        discount_amount: pricing.discountAmount > 0 ? pricing.discountAmount : 0,
        discount_reason: pricing.discountAmount > 0 ? discountReason || null : null,
        gas_fee: gasFeeSettings.gasFeeEnabled ? teamGasFee : 0,
        gas_fee_waived: gasFeeSettings.gasFeeEnabled ? gasFeeWaived : true,
        notes: notes || null,
        status: 'pending',
        rental_duration_type: durationType,
        // Same fallback as the renter booking path: vehicle, then team default; never an invented number.
        mileage_limit: selectedVehicle.default_mileage_limit ?? currentTeam?.default_mileage_limit ?? null,
        mileage_overage_fee: selectedVehicle.mileage_overage_rate ?? currentTeam?.default_mileage_overage_rate ?? null,
      } as any);

      // Reset form
      setVehicleId('');
      setSelectedCustomerId('new');
      setCustomerName('');
      setCustomerEmail('');
      setCustomerPhone('');
      setStartDate(undefined);
      setStartTime('09:00');
      setEndDate(undefined);
      setEndTime('09:00');
      setPickupLocationId('');
      setPickupLocationText('');
      setDropoffLocation('');
      setNotes('');
      setError(null);
      setDurationType('daily');
      setAiExpanded(false);
      setDiscountExpanded(false);
      setDiscountAmount('');
      setDiscountReason('');
      onOpenChange(false);
      
      toast({
        title: "Success",
        description: "Booking created successfully",
      });
    } catch (err) {
      setError('Failed to create booking. Please try again.');
      console.error('Booking error:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent 
        className="sm:max-w-[500px] max-h-[85vh] flex flex-col p-0"
        onInteractOutside={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="px-6 pt-6 pb-4 border-b flex-shrink-0">
          <DialogTitle className="flex items-center space-x-2">
            <CalendarIcon className="h-5 w-5 text-primary" />
            <span>New booking</span>
          </DialogTitle>
          <DialogDescription>
            Create a new booking for your fleet
          </DialogDescription>
        </DialogHeader>
        <PaymentDueGuard
          title="New bookings paused"
          body="Complete billing setup to create new bookings. Existing rentals and historical records are unaffected."
        >

        <ScrollArea className="flex-1 overflow-y-auto">
          <div className="px-6 py-4 space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {/* Vehicle Selection */}
            <div className="space-y-2">
              <Label htmlFor="vehicle">Vehicle</Label>
              <Select value={vehicleId} onValueChange={setVehicleId}>
                <SelectTrigger id="vehicle">
                  <SelectValue placeholder="Select vehicle" />
                </SelectTrigger>
                <SelectContent>
                  {vehicles.map((v) => {
                    const hasDateSelected = startDate && endDate;
                    const availability = vehicleAvailability[v.id];
                    const isUnavailable = hasDateSelected && availability && !availability.available;
                    return (
                      <SelectItem key={v.id} value={v.id} disabled={!!isUnavailable}>
                        <span className="flex items-center gap-2">
                          {v.name} - {money(v.current_rate)}/day
                          {isUnavailable && (
                            <span
                              className={cn(
                                'text-xs font-medium',
                                availability.reason === 'out_of_service' || availability.reason === 'maintenance_status'
                                  ? 'text-warning-text'
                                  : 'text-destructive-text'
                              )}
                            >
                              {availability.label}
                              {availability.detail ? ` · ${availability.detail}` : ''}
                            </span>
                          )}
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {/* Duration Selector - shown after vehicle selection */}
            {selectedVehicle && (
              <div className="space-y-2">
                <Label id="rental-duration-label">Rental duration</Label>
                <div role="group" aria-labelledby="rental-duration-label" className="flex flex-wrap gap-2">
                  {getAvailableDurations(
                    (selectedVehicle as any).rate_3hr,
                    (selectedVehicle as any).rate_6hr,
                  ).map((dt) => {
                    const rate = getRateForDuration(
                      dt,
                      Number(selectedVehicle.current_rate),
                      (selectedVehicle as any).rate_3hr,
                      (selectedVehicle as any).rate_6hr,
                      (selectedVehicle as any).rate_multiday,
                    );
                    return (
                      <button
                        key={dt}
                        type="button"
                        onClick={() => { setDurationType(dt); setEndDateManuallySet(false); }}
                        className={cn(
                          "px-3 py-2 rounded-lg border text-sm font-medium transition-colors",
                          durationType === dt
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background border-border hover:bg-muted"
                        )}
                      >
                        <span>{getDurationLabel(dt)}</span>
                        <span className="ml-1 opacity-75">{money(rate)}</span>
                      </button>
                    );
                  })}
                </div>
                {(durationType === '3hr' || durationType === '6hr') && (
                  <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    Select a pickup time — vehicle stays available for other bookings outside this window.
                  </p>
                )}
              </div>
            )}

            {/* Date-specific rates that apply to these dates */}
            {quotable && dateQuote?.has_overrides && (
              <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-medium">Special rates apply to these dates</div>
                    <p className="text-xs text-muted-foreground">
                      {dateQuote.breakdown.map((d) => `${niceDay(d.date)} ${money(Number(d.rate))}`).join(' · ')}. Average {money(dateQuote.average)}/day over {dateQuote.nights} {dateQuote.nights === 1 ? 'night' : 'nights'}.
                    </p>
                  </div>
                  <label className="flex shrink-0 items-center gap-2 text-xs">
                    <input type="checkbox" checked={useDateRates} onChange={(e) => setUseDateRates(e.target.checked)} className="h-4 w-4" />
                    Use them
                  </label>
                </div>
                {!useDateRates && <p className="text-xs text-muted-foreground">Off: this booking uses the regular {money(Number(tierRateForQuote))}/day for every night.</p>}
              </div>
            )}

            {/* MotorIQ rate advice for these dates (advice only; the rate for this booking is set above) */}
            {rateAdvice && vehicleId && (
              <Collapsible open={aiExpanded} onOpenChange={setAiExpanded}>
                <CollapsibleTrigger asChild>
                  <button type="button" className="w-full p-3 rounded-lg bg-primary/5 border border-primary/20 flex items-center justify-between hover:bg-primary/10 transition-colors">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-left">
                      <Sparkles className="h-4 w-4 text-accent-text" />
                      <span className="text-sm font-medium">
                        {rateAdvice.action === 'hold'
                          ? `MotorIQ: keep ${money(rateAdvice.listedRate)}/day`
                          : `MotorIQ suggests ${money(rateAdvice.recommendedRate)}/day`}
                      </span>
                      {rateAdvice.eventQuotes.length > 0 && (
                        <span className="text-xs text-success-text font-semibold">
                          Event dates: {money(rateAdvice.eventQuotes[0].rate)}/day (+{Math.round(rateAdvice.eventQuotes[0].premiumPct)}%)
                        </span>
                      )}
                    </div>
                    <ChevronDown className={cn(
                      "h-4 w-4 text-muted-foreground transition-transform",
                      aiExpanded && "rotate-180"
                    )} />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="pt-3 space-y-3">
                    <p className="text-sm text-muted-foreground">{rateAdvice.summary}</p>
                    {rateAdvice.reasons.length > 0 && (
                      <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-1">
                        {rateAdvice.reasons.map((r, idx) => <li key={idx}>{r}</li>)}
                      </ul>
                    )}
                    {rateAdvice.eventQuotes.map((e) => (
                      <p key={`${e.from}-${e.to}`} className="text-xs text-muted-foreground">
                        {niceRange(e.from, e.to)}: {e.names[0]}{e.names.length > 1 ? ` and ${e.names.length - 1} more` : ''}. A quote of {money(e.rate)}/day is about +{Math.round(e.premiumPct)}% (modeled, not yet measured on your results).
                      </p>
                    ))}
                    <p className="text-xs text-muted-foreground">Advice from your own bookings. The rate for this booking is the one shown above.</p>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            )}

            {/* Customer Selection */}
            <div className="space-y-2">
              <Label htmlFor="customer-select">Customer</Label>
              <Select value={selectedCustomerId} onValueChange={handleCustomerSelect}>
                <SelectTrigger id="customer-select">
                  <SelectValue placeholder={loadingCustomers ? "Loading customers..." : "Select or add customer"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">
                    <span className="flex items-center gap-2">
                      <UserPlus className="h-4 w-4" />
                      New customer
                    </span>
                  </SelectItem>
                  {customers.map((customer) => (
                    <SelectItem key={customer.id} value={customer.id}>
                      <span className="flex items-center gap-2">
                        <User className="h-4 w-4" />
                        {customer.full_name}
                        {customer.email && (
                          <span className="text-muted-foreground text-xs">({customer.email})</span>
                        )}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Customer Details */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2 col-span-2">
                <Label htmlFor="customer">Customer name</Label>
                <div className="relative">
                  <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="customer"
                    placeholder="John Smith"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="pl-10"
                    disabled={selectedCustomerId !== 'new'}
                  />
                </div>
                {selectedCustomerId !== 'new' && (
                  <p className="text-xs text-muted-foreground">
                    Auto-filled from CRM. Select "New Customer" to enter manually.
                  </p>
                )}
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="john@example.com"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  disabled={selectedCustomerId !== 'new'}
                />
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="phone">Phone</Label>
                <Input
                  id="phone"
                  type="tel"
                  placeholder="+1 234 567 8900"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
                {selectedCustomerId !== 'new' && (
                  <p className="text-xs text-muted-foreground">
                    Phone can be updated for this booking
                  </p>
                )}
              </div>
            </div>

            {/* Start Date & Time */}
            <div className="space-y-2">
              <Label htmlFor="pickup-date">Pickup date</Label>
              <div className="grid grid-cols-2 gap-2">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      id="pickup-date"
                      variant="outline"
                      className={cn(
                        "w-full justify-start text-left font-normal",
                        !startDate && "text-muted-foreground"
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {startDate ? format(startDate, "MMM d, yyyy") : "Select date"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={startDate}
                      onSelect={(date) => {
                        setStartDate(date);
                        // Auto-calculate end for hourly tiers
                        if (date && (durationType === '3hr' || durationType === '6hr')) {
                          setEndDate(date);
                          const [h, m] = startTime.split(':').map(Number);
                          const hours = durationType === '3hr' ? 3 : 6;
                          const endH = h + hours;
                          const endTimeVal = `${String(Math.min(endH, 22)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
                          setEndTime(endTimeVal);
                          setEndDateManuallySet(false);
                        }
                      }}
                      className={cn("p-3 pointer-events-auto")}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
                <TimeInput
                  aria-label="Pickup time"
                  value={startTime}
                  onValueChange={(val) => {
                    setStartTime(val);
                    if (startDate && (durationType === '3hr' || durationType === '6hr')) {
                      const [h, m] = val.split(':').map(Number);
                      const hours = durationType === '3hr' ? 3 : 6;
                      const endH = h + hours;
                      setEndTime(`${String(Math.min(endH, 22)).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
                      if (!endDate) setEndDate(startDate);
                      setEndDateManuallySet(false);
                    }
                  }}
                />
              </div>
            </div>

            {/* End Date & Time */}
            <div className="space-y-2">
              <Label htmlFor="return-date">Return date</Label>
              <div className="grid grid-cols-2 gap-2">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      id="return-date"
                      variant="outline"
                      className={cn(
                        "w-full justify-start text-left font-normal",
                        !endDate && "text-muted-foreground"
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {endDate ? format(endDate, "MMM d, yyyy") : "Select date"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={endDate}
                      onSelect={(date) => {
                        setEndDate(date);
                        setEndDateManuallySet(true);
                      }}
                      disabled={(date) => startDate ? date < startDate : false}
                      className={cn("p-3 pointer-events-auto")}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
                <TimeInput
                  aria-label="Return time"
                  value={endTime}
                  onValueChange={(val) => {
                    setEndTime(val);
                    setEndDateManuallySet(true);
                  }}
                  disabled={!!(durationType === '3hr' || durationType === '6hr') && !endDateManuallySet}
                />
              </div>
              {(durationType === '3hr' || durationType === '6hr') && !endDateManuallySet && startDate && (
                <p className="text-xs text-muted-foreground">
                  Auto-set to {durationType === '3hr' ? '3' : '6'} hours after pickup
                </p>
              )}
            </div>

            {/* Discount Section */}
            <Collapsible open={discountExpanded} onOpenChange={setDiscountExpanded}>
              <CollapsibleTrigger asChild>
                <button className="w-full p-3 rounded-lg bg-muted/30 border border-border flex items-center justify-between hover:bg-muted/50 transition-colors">
                  <div className="flex items-center gap-2">
                    <DollarSign className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium">Apply discount</span>
                    {Number(discountAmount) > 0 && (
                      <Badge variant="neutral" className="text-xs">-{money(discountAmount)}</Badge>
                    )}
                  </div>
                  <ChevronDown className={cn(
                    "h-4 w-4 text-muted-foreground transition-transform",
                    discountExpanded && "rotate-180"
                  )} />
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="pt-3 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="discount">Discount ({currency})</Label>
                      <div className="relative">
                        <DollarSign className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="discount"
                          type="number"
                          min="0"
                          step="1"
                          placeholder="0"
                          value={discountAmount}
                          onChange={(e) => setDiscountAmount(e.target.value)}
                          className="pl-10"
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="discount-reason">Reason</Label>
                      <Select value={discountReason} onValueChange={setDiscountReason}>
                        <SelectTrigger id="discount-reason">
                          <SelectValue placeholder="Select reason" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Promotional">Promotional</SelectItem>
                          <SelectItem value="Military Discount">Military discount</SelectItem>
                          <SelectItem value="Employee">Employee</SelectItem>
                          <SelectItem value="Friends and Family">Friends and family</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  {selectedVehicle && startDate && endDate && (() => {
                    const effectiveRate = resolveBookingRate();
                    const pricing = calculateBookingTotal({
                      startDate: new Date(startDateTimeStr),
                      endDate: new Date(endDateTimeStr),
                      dailyRate: effectiveRate,
                      discountAmount: Number(discountAmount) || 0,
                      gasFee: gasFeeSettings.gasFeeEnabled ? teamGasFee : 0,
                      gasFeeWaived,
                      durationType,
                    });
                    if (pricing.rentalDays <= 0) return null;
                    const isHourly = durationType === '3hr' || durationType === '6hr';
                    return (
                      <div className="space-y-1 text-sm p-2 rounded-lg bg-muted/30">
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">
                            {isHourly 
                              ? `${getDurationLabel(durationType)} Rate`
                            : `${pricing.rentalDays} day${pricing.rentalDays !== 1 ? 's' : ''} × ${money(effectiveRate)}`
                          }
                        </span>
                        <span>{money(pricing.rentalSubtotal)}</span>
                      </div>
                      {pricing.discountAmount > 0 && (
                        <div className="flex justify-between text-success-text">
                          <span>Discount</span>
                          <span>-{money(pricing.discountAmount)}</span>
                        </div>
                      )}
                      {pricing.gasFee > 0 && (
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Gas/re-fueling fee</span>
                          <span>{money(pricing.gasFee)}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-semibold border-t border-border pt-1 mt-1">
                        <span>Total</span>
                        <span>{money(pricing.grandTotal)}</span>
                      </div>
                      </div>
                    );
                  })()}
                </div>
              </CollapsibleContent>
            </Collapsible>

            {/* Gas Fee Toggle — only shown when enabled in team settings */}
            {gasFeeSettings.gasFeeEnabled && (
            <div className="flex items-center justify-between p-3 rounded-lg bg-muted/30 border border-border">
              <div className="flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-muted-foreground" />
                <div>
                  <span id="gas-fee-label" className="text-sm font-medium">Gas/re-fueling fee</span>
                  <p className="text-xs text-muted-foreground">{money(teamGasFee)} standard fee</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {gasFeeWaived && <span className="text-xs text-warning-text">Waived</span>}
                <Switch aria-labelledby="gas-fee-label" checked={!gasFeeWaived} onCheckedChange={(checked) => setGasFeeWaived(!checked)} />
              </div>
            </div>
            )}

            {/* Locations */}
            <div className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="pickup">Pickup location</Label>
                {locations.length > 0 ? (
                  <>
                    <Select value={effectivePickupLocationId} onValueChange={setPickupLocationId}>
                      <SelectTrigger id="pickup">
                        <SelectValue placeholder="Select pickup location" />
                      </SelectTrigger>
                      <SelectContent>
                        {locations.map((loc) => (
                          <SelectItem key={loc.id} value={loc.id}>
                            <span className="flex items-center gap-2">
                              <MapPin className="h-3 w-3" />
                              {loc.name}
                              {loc.is_default && " (Default)"}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {currentLocation && selectedLocationId !== 'all' && (
                      <p className="text-xs text-muted-foreground">
                        Auto-assigned to current location
                      </p>
                    )}
                  </>
                ) : (
                  <div className="relative">
                    <MapPin className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="pickup"
                      placeholder="Downtown, Airport, etc."
                      value={pickupLocationText}
                      onChange={(e) => setPickupLocationText(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                )}
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="dropoff">Drop-off location (optional)</Label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="dropoff"
                    placeholder="Same as pickup"
                    value={dropoffLocation}
                    onChange={(e) => setDropoffLocation(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-2">
              <Label htmlFor="notes">Notes</Label>
              <Textarea
                id="notes"
                placeholder="Special requests or additional information..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
              />
            </div>
          </div>
        </ScrollArea>

        <DialogFooter className="px-6 py-4 border-t flex-shrink-0 bg-background">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button 
            onClick={handleSubmit} 
            disabled={loading || !vehicleId || !customerName || !startDate || !endDate || (!effectivePickupLocationId && !pickupLocationText)}
            className="min-h-[44px]"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Creating...
              </>
            ) : (
              'Create booking'
            )}
          </Button>
        </DialogFooter>
        </PaymentDueGuard>
      </DialogContent>
    </Dialog>
  );
};
