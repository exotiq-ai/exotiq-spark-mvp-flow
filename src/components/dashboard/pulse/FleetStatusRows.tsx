import { useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { fleetStatusCounts } from "@/lib/fleetMetrics";
import { fleetStatusSegments } from "@/components/charts/FleetStatusDonut";
import { SECTION_CARD_INSET, SECTION_CARD_LIST, SECTION_CARD_ROW_BUTTON } from "@/lib/homeSurface";
import { cn } from "@/lib/utils";

/**
 * Fleet status as the flat hairline rows the rest of Pulse uses. The donut drew one ring that was almost
 * always a single colour (52 of 54 available), so the picture said less than the three numbers beside it.
 * Same figures, same destinations, same accessible names as the donut's legend; each row adds its share.
 * It sits in the Fleet status card (PulseSection): the line and the rows take the card's inset, and a row's hover
 * runs edge to edge on the card.
 */
export const FleetStatusRows = () => {
  const { vehicles, bookings } = useLocationFilteredFleet();
  const navigate = useNavigate();
  const counts = fleetStatusCounts(vehicles, bookings, new Date());
  const segments = fleetStatusSegments(counts);

  return (
    <div>
      <p className={cn(SECTION_CARD_INSET, "pb-3 text-sm text-muted-foreground")}>
        <span className="font-semibold tabular-nums text-foreground">{counts.total}</span>{" "}
        {counts.total === 1 ? "vehicle" : "vehicles"} in the fleet
      </p>
      <ul className={SECTION_CARD_LIST}>
        {segments.map((segment) => (
          <li key={segment.label}>
            <button
              type="button"
              onClick={() => navigate(segment.route)}
              aria-label={`${segment.value} ${segment.label}. Open ${segment.destination}`}
              className={cn("flex min-h-11 min-w-0 items-center gap-3 py-2", SECTION_CARD_ROW_BUTTON)}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: segment.color }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{segment.label}</span>
              <span className="shrink-0 text-sm font-semibold tabular-nums">{segment.value}</span>
              <span className="w-10 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                {counts.total > 0 ? `${Math.round((segment.value / counts.total) * 100)}%` : "—"}
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};
