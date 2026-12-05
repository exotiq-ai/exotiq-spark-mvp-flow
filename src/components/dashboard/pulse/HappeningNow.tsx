import { TodaySnapshot } from "./TodaySnapshot";
import { VehiclesOutNow } from "./VehiclesOutNow";
import { NextFourHours } from "./NextFourHours";
import { FleetStatusRows } from "./FleetStatusRows";
import { PulseSection } from "./PulseSection";

/**
 * Happening now: the day's figures on the page, then one card per section (PulseSection; no collapsible cards, no
 * icon chips). A section with nothing in it keeps its card and heading, with one muted line. Fleet status and
 * Next 4 hours sit side by side from lg and stack below it; each card is as tall as its own rows, so an empty
 * Next 4 hours is not stretched into a tall blank card beside Fleet status.
 */
export const HappeningNow = () => {
  return (
    <div className="space-y-6">
      <div data-tour="fleet-snapshot" className="border-b border-border pb-4">
        <TodaySnapshot />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <PulseSection title="Fleet status">
          <FleetStatusRows />
        </PulseSection>
        <NextFourHours />
      </div>

      <VehiclesOutNow />
    </div>
  );
};
