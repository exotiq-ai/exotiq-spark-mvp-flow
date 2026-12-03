import { cn } from "@/lib/utils";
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
 * QuickJumpTiles — 2×2 grid of module shortcuts with live counts.
 * Sits to the right of the LiveActivityStrip in the dashboard's 3rd band.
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
      <div className="grid grid-cols-2 gap-3">
        {tiles.map((tile) => (
          <button
            key={tile.id}
            type="button"
            onClick={() => onModuleClick(tile.id)}
            className={cn(
              "group relative text-left rounded-xl border border-border/60 bg-card/40 p-4",
              "transition-colors hover:border-border hover:bg-card",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              "min-h-[88px] flex flex-col justify-between",
            )}
          >
            <tile.icon
              className="absolute top-3 right-3 h-4 w-4 text-muted-foreground/40 group-hover:text-foreground/70 transition-colors"
              strokeWidth={1.75}
            />
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">{tile.label}</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {tile.meta}
              </span>
            </div>
            <div className="flex items-center justify-between">
              {tile.badge ? (
                <span className="text-xs font-medium text-warning-text">
                  {tile.badge}
                </span>
              ) : (
                <span />
              )}
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50 group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
            </div>
          </button>
        ))}
      </div>
    </section>
  );
};

export default QuickJumpTiles;
