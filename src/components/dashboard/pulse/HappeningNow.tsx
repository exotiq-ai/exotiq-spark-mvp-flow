import { TodaySnapshot } from "./TodaySnapshot";
import { VehiclesOutNow } from "./VehiclesOutNow";
import { NextFourHours } from "./NextFourHours";
import { FleetStatusRows } from "./FleetStatusRows";
import { PulseSection } from "./PulseSection";

/**
 * Happening now: the day's figures, then flat sections on one surface (no collapsible cards, no icon chips).
 * A section with nothing in it is one muted line.
 */
export const HappeningNow = () => {
  return (
    <div className="space-y-6">
      <div data-tour="fleet-snapshot" className="border-b border-border/60 pb-4">
        <TodaySnapshot />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <PulseSection title="Fleet status">
          <FleetStatusRows />
        </PulseSection>
        <NextFourHours />
      </div>

      <VehiclesOutNow />
    </div>
  );
};
