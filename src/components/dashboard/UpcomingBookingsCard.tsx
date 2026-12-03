import { useMemo, useState } from "react";
import { joinPresent } from "@/components/common/InlineList";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { VehicleThumbnail } from "@/components/common/VehicleThumbnail";
import { Tables } from "@/integrations/supabase/types";
import { formatCurrency } from "@/lib/utils";
import { bookingVehicleName } from "@/lib/vehicleDisplayName";
import { ShowMoreRow } from "@/components/dashboard/ShowMoreRow";
import { getBookingStatusBadgeClass, getBookingStatusLabel } from "@/lib/bookingStatus";
import { bookingListSummary, rentalLengthLabel } from "@/lib/bookingListSummary";

type Booking = Tables<"bookings">;
type Vehicle = Tables<"vehicles">;

interface UpcomingBookingsCardProps {
  bookings: Booking[];
  vehicles: Vehicle[];
  onBookingClick: (booking: Booking) => void;
}

/** Rows listed before "Show N more", which then lists the rest. */
const LISTED = 10;

/** Bookings overview: confirmed and pending pickups in the next 15 days, as flat rows. */
export const UpcomingBookingsCard = ({ bookings, vehicles, onBookingClick }: UpcomingBookingsCardProps) => {
  const upcomingBookings = useMemo(() => {
    const now = new Date();
    now.setHours(23, 59, 59, 999); // end of today
    const future = new Date(now);
    future.setDate(future.getDate() + 15);

    return bookings
      .filter(b => {
        const start = new Date(b.start_date);
        return (b.status === 'confirmed' || b.status === 'pending') && start > now && start <= future;
      })
      .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());
  }, [bookings]);

  const totalValue = useMemo(() => 
    upcomingBookings.reduce((sum, b) => sum + (b.total_value || 0), 0),
    [upcomingBookings]
  );

  // One name per car, as on Home and Fleet (src/lib/vehicleDisplayName.ts).
  const getVehicleDisplay = (booking: Booking) => bookingVehicleName(booking, vehicles);

  const [showAll, setShowAll] = useState(false);
  const displayed = showAll ? upcomingBookings : upcomingBookings.slice(0, LISTED);
  const remaining = upcomingBookings.length - displayed.length;
  // Nothing beside the title when there is nothing to count: no "0" badge.
  const summary = bookingListSummary(upcomingBookings.length, totalValue > 0 ? `${formatCurrency(totalValue)} booked` : null);

  return (
    // Flat: it sits in the Overview's one surface, under a hairline, not in a box of its own.
    <CollapsibleSection
      className="rounded-none border-0"
      // Section titles are one size across the module tabs (text-base, DESIGN_SYSTEM.md); the shared
      // section sets its title at text-sm, so the title span is raised here.
      headerClassName="[&>div>span:first-child]:text-base"
      title="Upcoming bookings"
      defaultOpen={true}
      badge={summary ? <span className="text-xs font-normal text-muted-foreground tabular-nums">{summary}</span> : undefined}
    >
      {displayed.length === 0 ? (
        <p className="text-sm text-muted-foreground py-2">No upcoming bookings in the next 15 days.</p>
      ) : (
        <>
          <ul className="divide-y divide-border/60 border-t border-border/60">
            {displayed.map(booking => {
              const when = joinPresent([format(new Date(booking.start_date), 'MMM d, yyyy'), rentalLengthLabel(booking.start_date, booking.end_date)]);
              return (
                <li key={booking.id}>
                  <button
                    type="button"
                    onClick={() => onBookingClick(booking)}
                    aria-label={`Open booking: ${getVehicleDisplay(booking)}, ${booking.customer_name}`}
                    className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                  >
                    <VehicleThumbnail
                      vehicleName={getVehicleDisplay(booking)}
                      imageUrl={vehicles.find(v => v.id === booking.vehicle_id)?.image_url}
                      size="avatar"
                      className="flex-shrink-0"
                    />
                    <span className="flex-1 min-w-0">
                      <span className="row-title block text-sm truncate">{getVehicleDisplay(booking)}</span>
                      <span className="block text-xs text-muted-foreground truncate">{booking.customer_name}</span>
                      <span className="block text-xs text-muted-foreground tabular-nums sm:hidden">{when}</span>
                    </span>
                    <span className="hidden sm:block flex-shrink-0 text-xs text-muted-foreground tabular-nums whitespace-nowrap">{when}</span>
                    <span className="flex flex-col items-end gap-1 flex-shrink-0 sm:flex-row sm:items-center sm:gap-2">
                      <span className="text-sm font-medium tabular-nums">{formatCurrency(Number(booking.total_value))}</span>
                      <Badge variant="outline" className={`text-xs ${getBookingStatusBadgeClass(booking.status)}`}>
                        {getBookingStatusLabel(booking.status)}
                      </Badge>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <ShowMoreRow
            className="border-t border-border/60"
            nextStep={remaining}
            shown={displayed.length}
            total={upcomingBookings.length}
            noun="upcoming bookings"
            onShowMore={() => setShowAll(true)}
          />
        </>
      )}
    </CollapsibleSection>
  );
};
