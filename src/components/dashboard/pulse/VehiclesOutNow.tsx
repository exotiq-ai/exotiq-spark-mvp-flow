import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { CollapsibleSection } from "./CollapsibleSection";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { fleetStatusCounts, lateReturnsAt, onRentBookingsAt } from "@/lib/fleetMetrics";
import { useNavigate } from "react-router-dom";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import { Car, AlertTriangle, ChevronRight } from "lucide-react";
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

  // One definition (src/lib/fleetMetrics.ts): "out" means on rent right now, which is the number the
  // snapshot tile and the Fleet status rows show. A checked-out rental whose return time has passed is a
  // late return: listed under its own heading, never as a second "Vehicles Out" count, and never dropped
  // because it is more than two days late. Confirmed bookings that were never checked out are not here:
  // no car is out, so they sit in Attention Required as "Never picked up".
  const outCount = fleetStatusCounts(vehicles, bookings, now).onRent;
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

  // Flat rows on hairlines inside the one section surface: car, renter, time left.
  const renderCards = (rows: RentalWithCountdown[]) => (
    <ul className="divide-y divide-border/60 border-t border-border/60">
      {rows.map((rental) => {
        const styles = getStatusStyles(rental.status);
        return (
          <li key={rental.id}>
            <button
              type="button"
              onClick={() => navigate(moduleIdToPath("book", { bookingId: rental.bookingId }))}
              aria-label={`${rental.vehicleName}, ${rental.customerName}, ${styles.label}: ${rental.timeRemaining}. View booking`}
              className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-md py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
      <Button
        variant="ghost"
        size="sm"
        className="w-full mt-2 min-h-10"
        onClick={() => navigate(moduleIdToPath("book"))}
      >
        {/* Bookings has no "late" or "on rent" view to land on, so the link says only where it goes. */}
        <span className="tabular-nums">{hidden}</span>&nbsp;more {label} not listed here. Open Bookings
      </Button>
    ) : null;

  return (
    <>
      <CollapsibleSection
        id="vehicles-out"
        title="Vehicles out"
        icon={<Car className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        badge={outCount}
      >
        {outBookings.length === 0 ? (
          <div className="flex items-center justify-center py-6 text-center">
            <div>
              <Car className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">No vehicles on rent right now</p>
            </div>
          </div>
        ) : (
          <>
            {renderCards(outBookings.slice(0, MAX_CARDS).map(toCard))}
            {moreButton(outBookings.length - MAX_CARDS, "on rent")}
          </>
        )}
      </CollapsibleSection>

      {lateBookings.length > 0 && (
        <CollapsibleSection
          id="late-returns"
          title="Late returns"
          icon={<AlertTriangle className="h-4 w-4 text-destructive-text" aria-hidden="true" />}
          badge={lateBookings.length}
          badgeVariant="destructive"
        >
          <p className="text-xs text-muted-foreground mb-2">
            The car was checked out and its return time has passed. Check the car in when it is back.
          </p>
          {renderCards(lateBookings.slice(0, MAX_CARDS).map(toCard))}
          {moreButton(lateBookings.length - MAX_CARDS, "late")}
        </CollapsibleSection>
      )}
    </>
  );
};
