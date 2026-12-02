import { Card } from "@/components/ui/card";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import {
  fleetStatusCounts,
  pickupProgressOnDay,
  returnProgressOnDay,
  sumCollectedOnDay,
} from "@/lib/fleetMetrics";
import { useNavigate } from "react-router-dom";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import { formatCurrency } from "@/lib/utils";
import {
  Car,
  ArrowUpRight,
  ArrowDownLeft,
  DollarSign,
  type LucideIcon,
} from "lucide-react";
import { format } from "date-fns";

interface SnapshotMetric {
  label: string;
  value: string;
  subtext: string;
  icon: LucideIcon;
  color: string;
  /** Where the tile leads. A tile with no destination is plain text, not a control. */
  to?: string;
  linkLabel?: string;
}

export const TodaySnapshot = () => {
  const { vehicles, bookings, payments } = useLocationFilteredFleet();
  const navigate = useNavigate();

  // Every count comes from src/lib/fleetMetrics.ts so this row, the Fleet Status donut and the
  // Vehicles Out list below can never disagree.
  const today = new Date();
  const fleet = fleetStatusCounts(vehicles, bookings, today);
  const pickups = pickupProgressOnDay(bookings, today);
  const returns = returnProgressOnDay(bookings, today);
  const todayRevenue = sumCollectedOnDay(payments, today);

  const metrics: SnapshotMetric[] = [
    {
      label: "Vehicles Out",
      value: `${fleet.onRent}`,
      subtext: `of ${fleet.total}`,
      icon: Car,
      color: "text-primary",
    },
    {
      label: "Pickups Today",
      value: pickups.total.toString(),
      subtext: `${pickups.pickedUp} picked up · ${pickups.toGo} to go`,
      icon: ArrowUpRight,
      color: "text-success",
      to: moduleIdToPath("book"),
      linkLabel: "Open Bookings",
    },
    {
      label: "Returns Today",
      value: returns.total.toString(),
      subtext: `${returns.completed} completed · ${returns.toGo} to go`,
      icon: ArrowDownLeft,
      color: "text-warning-tinted",
      to: moduleIdToPath("book"),
      linkLabel: "Open Bookings",
    },
    {
      label: "Collected Today",
      value: formatCurrency(todayRevenue),
      subtext: format(today, 'MMM d'),
      icon: DollarSign,
      color: "text-success",
      // Vault reads `view`, not `tab`.
      to: moduleIdToPath("vault", { view: "payments" }),
      linkLabel: "Open Vault payments",
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {metrics.map((metric) => {
        const body = (
          <>
            <div className="flex items-center gap-2 mb-2">
              <metric.icon className={`h-4 w-4 ${metric.color}`} aria-hidden="true" />
              <span className="text-xs text-muted-foreground">{metric.label}</span>
            </div>
            <div className="text-2xl font-bold tabular-nums">{metric.value}</div>
            <div className="text-xs text-muted-foreground">{metric.subtext}</div>
          </>
        );
        return (
          <Card key={metric.label} className="border-border/50 overflow-hidden">
            {metric.to ? (
              <button
                type="button"
                onClick={() => navigate(metric.to as string)}
                aria-label={`${metric.label}: ${metric.value}, ${metric.subtext}. ${metric.linkLabel}`}
                className="block w-full p-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                {body}
              </button>
            ) : (
              <div className="p-4">{body}</div>
            )}
          </Card>
        );
      })}
    </div>
  );
};
