import { useMemo } from 'react';
import { FleetMapPlaceholder } from '@/components/maps/FleetMapPlaceholder';
import { VehicleMapData } from '@/components/maps/VehicleMarker';
import { useLocationFilteredFleet } from '@/hooks/useLocationFilteredFleet';
import { lateReturnsAt, onRentBookingsAt } from '@/lib/fleetMetrics';
import { differenceInHours } from 'date-fns';

export const FleetMapTab = () => {
  const { vehicles, bookings } = useLocationFilteredFleet();

  const vehicleMapData: VehicleMapData[] = useMemo(() => {
    const now = new Date();
    // "On rent" and "late return" are the shared definitions (src/lib/fleetMetrics.ts), so the counts
    // here match Happening Now and Attention Required.
    const onRent = onRentBookingsAt(bookings, now);
    const late = lateReturnsAt(bookings, now);

    return vehicles.map((vehicle) => {
      const activeBooking = onRent.find((b) => b.vehicle_id === vehicle.id);
      const lateBooking = activeBooking ? undefined : late.find((b) => b.vehicle_id === vehicle.id);

      let status: VehicleMapData['status'] = 'available';
      let customerName: string | undefined;
      let returnTime: string | undefined;

      if (activeBooking) {
        status = 'rented';
        customerName = activeBooking.customer_name;
        const hoursUntilReturn = differenceInHours(new Date(activeBooking.end_date), now);
        returnTime = hoursUntilReturn <= 24 ? `${hoursUntilReturn}h left` : `${Math.floor(hoursUntilReturn / 24)}d left`;
      } else if (lateBooking) {
        status = 'attention';
        customerName = lateBooking.customer_name;
        const hoursOverdue = Math.abs(differenceInHours(new Date(lateBooking.end_date), now));
        returnTime = hoursOverdue >= 48 ? `${Math.floor(hoursOverdue / 24)}d overdue` : `${hoursOverdue}h overdue`;
      } else if (vehicle.ops_status === 'renter_has') {
        // Marked as with a renter, but no open booking covers it: worth a look.
        status = 'attention';
      } else if (vehicle.ops_status === 'check_in_required' || vehicle.ops_status === 'check_out_ready') {
        status = 'transit';
      } else if (vehicle.ops_status === 'needs_wash' || vehicle.ops_status === 'needs_fuel' || vehicle.ops_status === 'pending_inspection') {
        status = 'attention';
      }

      return {
        id: vehicle.id,
        name: `${vehicle.make} ${vehicle.model}`,
        status,
        // No position data yet: the placeholder draws sample positions and ignores these.
        lat: 0,
        lng: 0,
        customerName,
        returnTime,
      };
    });
  }, [vehicles, bookings]);

  // Sample-position panel until a telematics provider supplies real locations.
  return <FleetMapPlaceholder vehicles={vehicleMapData} />;
};
