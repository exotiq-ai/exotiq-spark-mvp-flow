import { Button } from "@/components/ui/button";
import { PulseSection } from "./PulseSection";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { useNavigate } from "react-router-dom";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import { ArrowUpRight, ArrowDownLeft, Phone } from "lucide-react";
import { format, addHours, isWithinInterval } from "date-fns";
import { cn } from "@/lib/utils";
import { SECTION_CARD_FOOTER_BUTTON, SECTION_CARD_LIST, SECTION_CARD_ROW_BUTTON } from "@/lib/homeSurface";

interface ScheduleEvent {
  id: string;
  bookingId: string;
  type: 'pickup' | 'return';
  time: Date;
  vehicleName: string;
  customerName: string;
  phone?: string;
}

export const NextFourHours = () => {
  const { bookings, vehicles } = useLocationFilteredFleet();
  const navigate = useNavigate();

  const now = new Date();
  const fourHoursFromNow = addHours(now, 4);

  const events: ScheduleEvent[] = [];

  bookings.forEach(booking => {
    const vehicle = vehicles.find(v => v.id === booking.vehicle_id);
    const vehicleName = vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown';

    const startDate = new Date(booking.start_date);
    const endDate = new Date(booking.end_date);

    if (booking.status === 'confirmed' && 
        isWithinInterval(startDate, { start: now, end: fourHoursFromNow })) {
      events.push({
        id: `pickup-${booking.id}`,
        bookingId: booking.id,
        type: 'pickup',
        time: startDate,
        vehicleName,
        customerName: booking.customer_name,
        phone: booking.customer_phone || undefined
      });
    }

    if ((booking.status === 'active' || booking.status === 'confirmed') && 
        isWithinInterval(endDate, { start: now, end: fourHoursFromNow })) {
      events.push({
        id: `return-${booking.id}`,
        bookingId: booking.id,
        type: 'return',
        time: endDate,
        vehicleName,
        customerName: booking.customer_name,
        phone: booking.customer_phone || undefined
      });
    }
  });

  events.sort((a, b) => a.time.getTime() - b.time.getTime());

  // Navigate to specific booking
  const handleEventClick = (bookingId: string) => {
    navigate(moduleIdToPath("book", { bookingId }));
  };

  return (
    <PulseSection
      title="Next 4 hours"
      count={events.length}
      isEmpty={events.length === 0}
      emptyText="Nothing due in the next 4 hours."
    >
        <div>
          {/* Plain rows on hairlines in the card. Pickup or return is the arrow and the word; neither is a state, so no tint. */}
          <ul className={SECTION_CARD_LIST}>
          {events.slice(0, 4).map((event) => {
            const isPickup = event.type === 'pickup';
            const Icon = isPickup ? ArrowUpRight : ArrowDownLeft;
            
            return (
              <li
                key={event.id}
                className="flex items-center justify-between"
              >
                <button
                  type="button"
                  onClick={() => handleEventClick(event.bookingId)}
                  aria-label={`${isPickup ? 'Pickup' : 'Return'} at ${format(event.time, 'h:mm a')}: ${event.vehicleName}, ${event.customerName}. View booking`}
                  // The card's row (src/lib/homeSurface.ts) as a flex item: its hover runs from the card's left edge to
                  // the call button, or to the right edge when no call button shares the line.
                  className={cn(
                    "flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2",
                    SECTION_CARD_ROW_BUTTON,
                    event.phone && "pr-2 sm:pr-2",
                  )}
                >
                  <Icon className="h-4 w-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
                  <span className="w-[4.5rem] shrink-0 text-sm font-medium tabular-nums">{format(event.time, 'h:mm a')}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{isPickup ? 'Pickup' : 'Return'}</span>
                  <span className="text-sm truncate">{event.vehicleName}</span>
                  <span className="text-xs text-muted-foreground truncate hidden sm:inline">
                    · {event.customerName}
                  </span>
                </button>
                {event.phone && (
                  // The phone icon lines up with the card's inset (the 40 px target holds 12 px around it).
                  <Button variant="ghost" size="icon" className="mr-1 h-10 w-10 flex-shrink-0 sm:mr-2" asChild>
                    <a href={`tel:${event.phone}`} aria-label={`Call ${event.customerName}`}>
                      <Phone className="h-4 w-4" aria-hidden="true" />
                    </a>
                  </Button>
                )}
              </li>
            );
          })}
          </ul>
          
          {events.length > 4 && (
            <Button 
              variant="ghost" 
              size="sm"
              className={cn(SECTION_CARD_FOOTER_BUTTON, "min-h-10")}
              onClick={() => navigate(moduleIdToPath("book", { tab: "calendar" }))}
            >
              +{events.length - 4} more
            </Button>
          )}
        </div>
    </PulseSection>
  );
};
