import { useState, useId } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { useFleet } from "@/contexts/FleetContext";
import { format } from "date-fns";
import { Calendar as CalendarIcon, MapPin, Clock, DollarSign } from "lucide-react";
import { cn } from "@/lib/utils";
import { calculateBookingTotal, getGasFeeForTeam } from "@/lib/pricingUtils";
import { TimeInput } from "@/components/ui/time-input";
import type { Database } from "@/integrations/supabase/types";
import { useTeamGasFeeSettings } from '@/hooks/useTeamGasFeeSettings';
import { PaymentDueGuard } from '@/components/guards/PaymentDueGuard';
import { useMoney } from '@/hooks/useMoney';

type Booking = Database["public"]["Tables"]["bookings"]["Row"];

interface EditBookingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  booking: Booking;
  dailyRate: number;
  onBookingUpdated: () => void;
}

export const EditBookingDialog = ({
  open,
  onOpenChange,
  booking,
  dailyRate,
  onBookingUpdated,
}: EditBookingDialogProps) => {
  const { updateBookingDetails } = useFleet();
  const { money } = useMoney();
  const gasFeeSettings = useTeamGasFeeSettings();
  const teamGasFee = getGasFeeForTeam(gasFeeSettings.gasFeeAmount);
  
  const [startDate, setStartDate] = useState<Date>(new Date(booking.start_date));
  const fieldId = useId();
  const [startTime, setStartTime] = useState(() => {
    const d = new Date(booking.start_date);
    return `${String(d.getHours()).padStart(2, '0')}:${String(Math.floor(d.getMinutes() / 30) * 30).padStart(2, '0')}`;
  });
  const [endDate, setEndDate] = useState<Date>(new Date(booking.end_date));
  const [endTime, setEndTime] = useState(() => {
    const d = new Date(booking.end_date);
    return `${String(d.getHours()).padStart(2, '0')}:${String(Math.floor(d.getMinutes() / 30) * 30).padStart(2, '0')}`;
  });
  const [pickupLocation, setPickupLocation] = useState(booking.pickup_location);
  const [dropoffLocation, setDropoffLocation] = useState(booking.dropoff_location || booking.pickup_location);
  const [notes, setNotes] = useState(booking.notes || "");
  const [gasFeeWaived, setGasFeeWaived] = useState((booking as any).gas_fee_waived ?? false);
  const [isUpdating, setIsUpdating] = useState(false);

  // Combine date + time
  const combineDateTime = (date: Date, time: string): Date => {
    const [h, m] = time.split(':').map(Number);
    const combined = new Date(date);
    combined.setHours(h, m, 0, 0);
    return combined;
  };

  const effectiveStartDate = combineDateTime(startDate, startTime);
  const effectiveEndDate = combineDateTime(endDate, endTime);

  // Use centralized pricing - preserve existing discount & delivery fee
  const pricing = calculateBookingTotal({
    startDate: effectiveStartDate,
    endDate: effectiveEndDate,
    dailyRate,
    discountAmount: Number(booking.discount_amount) || 0,
    gasFee: Number((booking as any).gas_fee) || teamGasFee,
    gasFeeWaived,
    deliveryFee: Number(booking.delivery_fee) || 0,
    durationType: (booking as any).rental_duration_type || 'daily',
  });

  const totalDiff = pricing.grandTotal - Number(booking.total_value);

  const handleUpdate = async () => {
    setIsUpdating(true);
    try {
      await updateBookingDetails(booking.id, {
        start_date: effectiveStartDate.toISOString(),
        end_date: effectiveEndDate.toISOString(),
        pickup_location: pickupLocation,
        dropoff_location: dropoffLocation,
        notes,
        total_value: pricing.grandTotal,
        daily_rate: dailyRate,
        gas_fee_waived: gasFeeWaived,
      } as any);
      onBookingUpdated();
      onOpenChange(false);
    } catch (error) {
      console.error("Failed to update booking:", error);
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px] max-h-[85vh] flex flex-col p-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b flex-shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <CalendarIcon className="h-5 w-5" />
            Edit booking
          </DialogTitle>
          <DialogDescription>
            Update booking dates, location, and notes.
          </DialogDescription>
        </DialogHeader>
        <PaymentDueGuard
          title="Booking edits paused"
          body="Complete billing setup to edit bookings. You can still view all booking details."
        >

        <ScrollArea className="flex-1 overflow-y-auto">
          <div className="px-6 py-4 space-y-4">
            {/* Pickup Date & Time */}
            <div className="space-y-2">
              <Label htmlFor={`${fieldId}-start-date`}>Pickup date & time</Label>
              <div className="grid grid-cols-2 gap-2">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      id={`${fieldId}-start-date`}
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
                      onSelect={(date) => date && setStartDate(date)}
                      className={cn("p-3 pointer-events-auto")}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
                <TimeInput value={startTime} onValueChange={setStartTime} aria-label="Pickup time" />
              </div>
            </div>

            {/* Return Date & Time */}
            <div className="space-y-2">
              <Label htmlFor={`${fieldId}-end-date`}>Return date & time</Label>
              <div className="grid grid-cols-2 gap-2">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      id={`${fieldId}-end-date`}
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
                      onSelect={(date) => date && setEndDate(date)}
                      disabled={(date) => date < startDate}
                      className={cn("p-3 pointer-events-auto")}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
                <TimeInput value={endTime} onValueChange={setEndTime} aria-label="Return time" />
              </div>
            </div>

            {/* Price Breakdown */}
            <div className="p-3 rounded-lg bg-muted/30 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  Rental ({pricing.rentalDays} day{pricing.rentalDays !== 1 ? "s" : ""} × {money(dailyRate)})
                </span>
                <span className="font-medium">{money(pricing.rentalSubtotal)}</span>
              </div>
              {pricing.discountAmount > 0 && (
                <div className="flex items-center justify-between text-success-text">
                  <span>Discount {booking.discount_reason && `(${booking.discount_reason})`}</span>
                  <span>-{money(pricing.discountAmount)}</span>
                </div>
              )}
              {pricing.gasFee > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Gas/re-fueling fee</span>
                  <span className="font-medium">{money(pricing.gasFee)}</span>
                </div>
              )}
              {pricing.deliveryFee > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Delivery fee</span>
                  <span className="font-medium">{money(pricing.deliveryFee)}</span>
                </div>
              )}
              <Separator />
              <div className="flex items-center justify-between font-semibold">
                <span className="flex items-center gap-2">
                  <DollarSign className="h-4 w-4" />
                  Total
                </span>
                <span>{money(pricing.grandTotal)}</span>
              </div>
              {totalDiff !== 0 && (
                <div className={`text-xs text-right ${totalDiff > 0 ? "text-success-text" : "text-warning-text"}`}>
                  {totalDiff > 0 ? "+" : ""}{money(totalDiff)} from original
                </div>
              )}
            </div>

            {/* Gas Fee Toggle — only shown when enabled in team settings */}
            {gasFeeSettings.gasFeeEnabled && (
            <div className="flex items-center justify-between p-3 rounded-lg bg-muted/30 border border-border">
              <div>
                <span id={`${fieldId}-gas`} className="text-sm font-medium">Gas/re-fueling fee</span>
                <p className="text-xs text-muted-foreground">{money(teamGasFee)} standard fee</p>
              </div>
              <div className="flex items-center gap-2">
                {gasFeeWaived && <span className="text-xs text-warning-text">Waived</span>}
                <Switch aria-labelledby={`${fieldId}-gas`} checked={!gasFeeWaived} onCheckedChange={(checked) => setGasFeeWaived(!checked)} />
              </div>
            </div>
            )}

            {/* Locations */}
            <div className="space-y-2">
              <Label htmlFor={`${fieldId}-pickup`} className="flex items-center gap-2">
                <MapPin className="h-4 w-4" />
                Pickup location
              </Label>
              <Input
                id={`${fieldId}-pickup`}
                value={pickupLocation}
                onChange={(e) => setPickupLocation(e.target.value)}
                placeholder="Enter pickup location"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor={`${fieldId}-dropoff`} className="flex items-center gap-2">
                <MapPin className="h-4 w-4" />
                Drop-off Location
              </Label>
              <Input
                id={`${fieldId}-dropoff`}
                value={dropoffLocation}
                onChange={(e) => setDropoffLocation(e.target.value)}
                placeholder="Enter drop-off location (same as pickup if blank)"
              />
            </div>

            {/* Notes */}
            <div className="space-y-2">
              <Label htmlFor={`${fieldId}-notes`}>Notes</Label>
              <Textarea
                id={`${fieldId}-notes`}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add any special instructions..."
                rows={3}
              />
            </div>
          </div>
        </ScrollArea>

        <DialogFooter className="px-6 py-4 border-t flex-shrink-0 bg-background">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleUpdate} disabled={isUpdating} className="min-h-[44px]">
            {isUpdating ? "Updating..." : "Save changes"}
          </Button>
        </DialogFooter>
        </PaymentDueGuard>
      </DialogContent>
    </Dialog>
  );
};
