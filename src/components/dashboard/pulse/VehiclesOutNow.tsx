import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { PulseSection } from "./PulseSection";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { fleetStatusCounts, lateReturnsAt, onRentBookingsAt } from "@/lib/fleetMetrics";
import { useNavigate } from "react-router-dom";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import { ChevronRight } from "lucide-react";
import { SECTION_CARD_FOOTER_BUTTON, SECTION_CARD_INSET, SECTION_CARD_LIST, SECTION_CARD_ROW_BUTTON } from "@/lib/homeSurface";
import { cn } from "@/lib/utils";
import { differenceInMinutes, differenceInHours, differenceInDays } from "date-fns";

interface RentalWithCountdown {
  id: string;
  bookingId: string;
  vehicleName: string;
  customerName: string;
  status: 'on-time' | 'returning-soon' | 'overdue';
  timeRemaining: string;
}

const MAX_CARDS = 8;

export const VehiclesOutNow = () => {
  const { bookings, vehicles } = useLocationFilteredFleet();
  const navigate = useNavigate();
  // Re-evaluated every minute so countdowns and the out / late split stay current.
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(interval);
  }, []);

  // One definition (src/lib/fleetMetrics.ts). The snapshot's "Vehicles out" is on rent + late, and this
  // component lists exactly those two groups: "On rent" (the rental has not ended) and "Late returns"
  // (checked out, return time passed: the car is off the lot, so it is out, never "available"). Confirmed
  // bookings that were never checked out are not here: no car is out, so they sit in Attention required as
  // "Never picked up".
  const fleet = fleetStatusCounts(vehicles, bookings, now);
  const outBookings = onRentBookingsAt(bookings, now).sort(
    (a, b) => new Date(a.end_date).getTime() - new Date(b.end_date).getTime(),
  );
  const lateBookings = lateReturnsAt(bookings, now);

  const toCard = (booking: (typeof bookings)[number]): RentalWithCountdown => {
    const vehicle = vehicles.find(v => v.id === booking.vehicle_id);
    const returnDate = new Date(booking.end_date);
    const minutesRemaining = differenceInMinutes(returnDate, now);
    const hoursRemaining = differenceInHours(returnDate, now);

    let status: RentalWithCountdown['status'] = 'on-time';
    let timeRemaining = '';

    if (returnDate < now) {
      status = 'overdue';
      const daysOverdue = differenceInDays(now, returnDate);
      const overdueHours = Math.abs(hoursRemaining);
      if (daysOverdue >= 1) {
        timeRemaining = `${daysOverdue}d late`;
      } else if (overdueHours >= 1) {
        timeRemaining = `${overdueHours}h late`;
      } else {
        timeRemaining = `${Math.abs(minutesRemaining)}m late`;
      }
    } else if (hoursRemaining <= 2) {
      status = 'returning-soon';
      timeRemaining = minutesRemaining >= 60
        ? `${hoursRemaining}h ${minutesRemaining % 60}m`
        : `${minutesRemaining}m`;
    } else {
      timeRemaining = hoursRemaining >= 24
        ? `${Math.floor(hoursRemaining / 24)}d ${hoursRemaining % 24}h`
        : `${hoursRemaining}h`;
    }

    return {
      id: booking.id,
      bookingId: booking.id,
      vehicleName: vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown',
      customerName: booking.customer_name,
      status,
      timeRemaining,
    };
  };

  // The time left is coloured only when it is the message: late (red) or due back within two hours (amber).
  const getStatusStyles = (status: RentalWithCountdown['status']) => {
    switch (status) {
      case 'overdue':
        return { text: 'text-destructive-text font-semibold', label: 'Late' };
      case 'returning-soon':
        return { text: 'text-warning-text font-semibold', label: 'Returning soon' };
      default:
        return { text: 'text-foreground', label: 'On time' };
    }
  };

  // Flat rows on hairlines inside the section's card: car, renter, time left. A row's hover runs edge to edge.
  const renderCards = (rows: RentalWithCountdown[]) => (
    <ul className={SECTION_CARD_LIST}>
      {rows.map((rental) => {
        const styles = getStatusStyles(rental.status);
        return (
          <li key={rental.id}>
            <button
              type="button"
              onClick={() => navigate(moduleIdToPath("book", { bookingId: rental.bookingId }))}
              aria-label={`${rental.vehicleName}, ${rental.customerName}, ${styles.label}: ${rental.timeRemaining}. View booking`}
              className={cn("flex min-h-11 min-w-0 items-center gap-3 py-2", SECTION_CARD_ROW_BUTTON)}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{rental.vehicleName}</span>
                <span className="block truncate text-xs text-muted-foreground">{rental.customerName}</span>
              </span>
              <span className={`shrink-0 text-sm tabular-nums ${styles.text}`}>{rental.timeRemaining}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );

  const moreButton = (hidden: number, label: string) =>
    hidden > 0 ? (
      // The card's last row, under a hairline.
      <Button
        variant="ghost"
        size="sm"
        className={cn(SECTION_CARD_FOOTER_BUTTON, "min-h-10")}
        onClick={() => navigate(moduleIdToPath("book"))}
      >
        {/* Bookings has no "late" or "on rent" view to land on, so the link says only where it goes. */}
        <span className="tabular-nums">{hidden}</span>&nbsp;more {label} not listed here. Open Bookings
      </Button>
    ) : null;

  return (
    <div className="space-y-6">
      <PulseSection
        title="On rent"
        count={fleet.onRent}
        isEmpty={outBookings.length === 0}
        emptyText="No cars on rent right now."
      >
        {renderCards(outBookings.slice(0, MAX_CARDS).map(toCard))}
        {moreButton(outBookings.length - MAX_CARDS, "on rent")}
      </PulseSection>

      {lateBookings.length > 0 && (
        <PulseSection title="Late returns" count={lateBookings.length} countTone="destructive">
          <p className={cn(SECTION_CARD_INSET, "pb-3 text-xs text-muted-foreground")}>
            The car was checked out and its return time has passed. Check the car in when it is back.
          </p>
          {renderCards(lateBookings.slice(0, MAX_CARDS).map(toCard))}
          {moreButton(lateBookings.length - MAX_CARDS, "late")}
        </PulseSection>
      )}
    </div>
  );
};
