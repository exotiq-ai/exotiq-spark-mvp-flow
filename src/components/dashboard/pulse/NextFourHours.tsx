import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CollapsibleSection } from "./CollapsibleSection";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { useNavigate } from "react-router-dom";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import { 
  Clock, 
  ArrowUpRight, 
  ArrowDownLeft,
  Phone
} from "lucide-react";
import { format, addHours, isWithinInterval } from "date-fns";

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
    <CollapsibleSection
      id="next-4-hours"
      title="Next 4 hours"
      icon={<Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
      badge={events.length}
    >
      {events.length === 0 ? (
        <div className="flex items-center justify-center py-4 text-center">
          <p className="text-sm text-muted-foreground">No scheduled events</p>
        </div>
      ) : (
        <div>
          {/* Plain rows on hairlines. Pickup or return is the arrow and the word; neither is a state, so no tint. */}
          <ul className="divide-y divide-border/60 border-t border-border/60">
          {events.slice(0, 4).map((event) => {
            const isPickup = event.type === 'pickup';
            const Icon = isPickup ? ArrowUpRight : ArrowDownLeft;
            
            return (
              <li
                key={event.id}
                className="flex items-center justify-between gap-1"
              >
                <button
                  type="button"
                  onClick={() => handleEventClick(event.bookingId)}
                  aria-label={`${isPickup ? 'Pickup' : 'Return'} at ${format(event.time, 'h:mm a')}: ${event.vehicleName}, ${event.customerName}. View booking`}
                  className="flex min-h-11 items-center gap-2 flex-1 min-w-0 py-2 pr-2 rounded-md text-left hover:bg-muted/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                  <Button variant="ghost" size="icon" className="h-10 w-10 flex-shrink-0" asChild>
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
              className="w-full min-h-10"
              onClick={() => navigate(moduleIdToPath("book", { tab: "calendar" }))}
            >
              +{events.length - 4} more
            </Button>
          )}
        </div>
      )}
    </CollapsibleSection>
  );
};
