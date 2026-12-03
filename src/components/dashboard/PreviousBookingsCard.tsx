import { useMemo, useState } from "react";
import { format } from "date-fns";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { VehicleThumbnail } from "@/components/common/VehicleThumbnail";
import { Tables } from "@/integrations/supabase/types";
import { formatCurrency } from "@/lib/utils";
import { bookingVehicleName } from "@/lib/vehicleDisplayName";
import { ShowMoreRow } from "@/components/dashboard/ShowMoreRow";
import { bookingListSummary } from "@/lib/bookingListSummary";

type Booking = Tables<"bookings">;
type Vehicle = Tables<"vehicles">;

interface PreviousBookingsCardProps {
  bookings: Booking[];
  vehicles: Vehicle[];
  onBookingClick: (booking: Booking) => void;
}

/** Rows listed before "Show N more", which then lists the rest. */
const LISTED = 10;

/** Bookings overview: rentals completed in the last 30 days, as flat rows. */
export const PreviousBookingsCard = ({ bookings, vehicles, onBookingClick }: PreviousBookingsCardProps) => {
  const previousBookings = useMemo(() => {
    const now = new Date();
    const past = new Date(now);
    past.setDate(past.getDate() - 30);

    return bookings
      .filter(b => {
        const end = new Date(b.end_date);
        return b.status === 'completed' && end >= past && end <= now;
      })
      .sort((a, b) => new Date(b.end_date).getTime() - new Date(a.end_date).getTime());
  }, [bookings]);

  const totalValue = useMemo(() =>
    previousBookings.reduce((sum, b) => sum + (b.total_value || 0), 0),
    [previousBookings]
  );

  // One name per car, as on Home and Fleet (src/lib/vehicleDisplayName.ts).
  const getVehicleDisplay = (booking: Booking) => bookingVehicleName(booking, vehicles);

  const formatDateRange = (start: string, end: string) =>
    `${format(new Date(start), 'MMM d')} – ${format(new Date(end), 'MMM d, yyyy')}`;

  const [showAll, setShowAll] = useState(false);
  const displayed = showAll ? previousBookings : previousBookings.slice(0, LISTED);
  const remaining = previousBookings.length - displayed.length;
  // Nothing beside the title when there is nothing to count: no "0" badge.
  const summary = bookingListSummary(previousBookings.length, totalValue > 0 ? `${formatCurrency(totalValue)} in rentals` : null);

  return (
    // Flat: it sits in the Overview's one surface, under a hairline, not in a box of its own.
    <CollapsibleSection
      className="rounded-none border-0"
      // Section titles are one size across the module tabs (text-base, DESIGN_SYSTEM.md); the shared
      // section sets its title at text-sm, so the title span is raised here.
      headerClassName="[&>div>span:first-child]:text-base"
      title="Completed bookings"
      defaultOpen={false}
      badge={summary ? <span className="text-xs font-normal text-muted-foreground tabular-nums">{summary}</span> : undefined}
    >
      {displayed.length === 0 ? (
        <p className="text-sm text-muted-foreground py-2">No completed bookings in the last 30 days.</p>
      ) : (
        <>
          {/* Every row here is a completed booking, so the rows carry no status badge. */}
          <ul className="divide-y divide-border/60 border-t border-border/60">
            {displayed.map(booking => {
              const when = formatDateRange(booking.start_date, booking.end_date);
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
                    <span className="flex-shrink-0 text-sm font-medium tabular-nums">{formatCurrency(Number(booking.total_value))}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <ShowMoreRow
            className="border-t border-border/60"
            nextStep={remaining}
            shown={displayed.length}
            total={previousBookings.length}
            noun="completed bookings"
            onShowMore={() => setShowAll(true)}
          />
        </>
      )}
    </CollapsibleSection>
  );
};
