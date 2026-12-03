import { cn } from "@/lib/utils";
import { HOME_CARD } from "@/lib/homeSurface";
import {
  Calendar,
  Car,
  BarChart3,
  TrendingUp,
  ChevronRight,
} from "lucide-react";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { bookingsForToday } from "@/lib/todaysBookings";
import { useMemo } from "react";

/**
 * What the Bookings tile counts, said in the words the Bookings page uses: the rows of Today's schedule
 * (today's pickups and returns, late returns, and cars out). Home's summary row counts only pickups and
 * returns due today, so a bare "1 today" beside "0 Pickups · 0 Returns" read as a contradiction.
 */
export function bookingsTileMeta(count: number): string {
  return count === 0 ? "Nothing scheduled today" : `${count} on today's schedule`;
}

interface QuickJumpTilesProps {
  onModuleClick: (moduleId: string) => void;
}

/**
 * QuickJumpTiles — "Jump to": four module shortcuts with live counts, as rows in one Home card.
 * Phone only, under Recent activity; from 768 px the sidebar rail lists every destination.
 */
export const QuickJumpTiles = ({ onModuleClick }: QuickJumpTilesProps) => {
  const { vehicles, bookings } = useLocationFilteredFleet();

  const { todayBookings, vehicleCount, pendingCount } = useMemo(() => {
    // Same rule as the Bookings page's "Today" (cancelled bookings are not today's work), so
    // the two screens show the same number.
    const todayB = bookingsForToday(bookings).length;

    const pending = bookings.filter((b) => b.status === "pending").length;

    return {
      todayBookings: todayB,
      vehicleCount: vehicles.length,
      pendingCount: pending,
    };
  }, [vehicles, bookings]);

  const tiles = [
    {
      id: "book",
      label: "Bookings",
      meta: bookingsTileMeta(todayBookings),
      icon: Calendar,
      badge: pendingCount > 0 ? `${pendingCount} pending` : null,
    },
    {
      id: "fleet",
      label: "Fleet",
      meta: `${vehicleCount} ${vehicleCount === 1 ? "vehicle" : "vehicles"}`,
      icon: Car,
      badge: null,
    },
    {
      id: "pulse",
      label: "Pulse",
      meta: "Live ops",
      icon: BarChart3, // the sidebar and More sheet mark Pulse with BarChart3
      badge: null,
    },
    {
      id: "motoriq",
      label: "MotorIQ",
      meta: "Pricing",
      icon: TrendingUp,
      badge: null,
    },
  ];

  return (
    <section className="space-y-3" aria-label="Quick jump">
      <h2 className="section-title text-foreground">Jump to</h2>
      {/* One card of rows (icon, name, what is there, chevron), not four same-size tiles. */}
      <ul className={cn(HOME_CARD, "overflow-hidden divide-y divide-border/60")}>
        {tiles.map((tile) => (
          <li key={tile.id}>
            <button
              type="button"
              onClick={() => onModuleClick(tile.id)}
              className="group flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <tile.icon className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                <span className="text-sm font-medium text-foreground">{tile.label}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{tile.meta}</span>
              </span>
              {tile.badge && <span className="shrink-0 text-xs font-medium text-warning-text">{tile.badge}</span>}
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60 group-hover:text-foreground" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default QuickJumpTiles;
