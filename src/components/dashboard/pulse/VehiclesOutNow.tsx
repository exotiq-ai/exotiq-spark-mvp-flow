import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { CollapsibleSection } from "./CollapsibleSection";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { fleetStatusCounts, lateReturnsAt, onRentBookingsAt } from "@/lib/fleetMetrics";
import { useNavigate } from "react-router-dom";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import {
  Car,
  Clock,
  User,
  AlertTriangle,
  CheckCircle2,
  Timer,
  ChevronRight
} from "lucide-react";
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
  // snapshot tile and the Fleet Status donut show. A rental whose return time has passed is a late
  // return: listed under its own heading, never as a second "Vehicles Out" count, and never dropped
  // because it is more than two days late.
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

  const getStatusStyles = (status: RentalWithCountdown['status']) => {
    switch (status) {
      case 'overdue':
        return { text: 'text-destructive', bg: 'bg-destructive/10', icon: AlertTriangle, label: 'Late' };
      case 'returning-soon':
        return { text: 'text-warning-tinted', bg: 'bg-warning/10', icon: Timer, label: 'Returning soon' };
      default:
        return { text: 'text-success', bg: 'bg-success/10', icon: CheckCircle2, label: 'On time' };
    }
  };

  const renderCards = (rows: RentalWithCountdown[]) => (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
      {rows.map((rental) => {
        const styles = getStatusStyles(rental.status);
        const StatusIcon = styles.icon;
        return (
          <button
            key={rental.id}
            type="button"
            onClick={() => navigate(moduleIdToPath("book", { bookingId: rental.bookingId }))}
            aria-label={`${rental.vehicleName}, ${rental.customerName}, ${styles.label}: ${rental.timeRemaining}. View booking`}
            className={`min-w-0 p-3 rounded-lg text-left ${styles.bg} transition-colors group border border-transparent hover:border-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium truncate flex-1">{rental.vehicleName}</span>
              <div className="flex items-center gap-0.5 flex-shrink-0 ml-1">
                <StatusIcon className={`h-3 w-3 ${styles.text}`} aria-hidden="true" />
                <ChevronRight className="h-3 w-3 text-muted-foreground/50 opacity-0 group-hover:opacity-100 transition-opacity" aria-hidden="true" />
              </div>
            </div>
            <div className="flex items-center text-xs text-muted-foreground mb-1">
              <User className="h-3 w-3 mr-1 flex-shrink-0" aria-hidden="true" />
              <span className="truncate">{rental.customerName}</span>
            </div>
            <div className={`flex items-center text-xs font-semibold ${styles.text}`}>
              <Clock className="h-3 w-3 mr-1" aria-hidden="true" />
              {rental.timeRemaining}
            </div>
          </button>
        );
      })}
    </div>
  );

  const moreButton = (hidden: number, label: string) =>
    hidden > 0 ? (
      <Button
        variant="ghost"
        size="sm"
        className="w-full mt-2 min-h-10"
        onClick={() => navigate(moduleIdToPath("book"))}
      >
        +{hidden} more {label} in Bookings
      </Button>
    ) : null;

  return (
    <>
      <CollapsibleSection
        id="vehicles-out"
        title="Vehicles Out"
        icon={<Car className="h-4 w-4 text-primary" aria-hidden="true" />}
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
          title="Late Returns"
          icon={<AlertTriangle className="h-4 w-4 text-destructive" aria-hidden="true" />}
          badge={lateBookings.length}
          badgeVariant="destructive"
        >
          <p className="text-xs text-muted-foreground mb-2">
            Return time has passed and the booking is still open. Check the car in, or close the booking.
          </p>
          {renderCards(lateBookings.slice(0, MAX_CARDS).map(toCard))}
          {moreButton(lateBookings.length - MAX_CARDS, "late")}
        </CollapsibleSection>
      )}
    </>
  );
};
