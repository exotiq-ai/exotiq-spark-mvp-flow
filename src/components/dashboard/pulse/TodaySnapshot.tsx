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
import { format } from "date-fns";
import { KpiRail, type KpiRailItem } from "@/components/common/KpiRail";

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

  /** A figure that leads somewhere is a button named with its figure, its context and where it goes. */
  const linked = (
    item: Omit<KpiRailItem, "onClick" | "actionLabel"> & { value: string; hint: string },
    to: string,
    linkLabel: string,
  ): KpiRailItem => ({
    ...item,
    onClick: () => navigate(to),
    actionLabel: `${item.label}: ${item.value}, ${item.hint}. ${linkLabel}`,
  });

  const items: KpiRailItem[] = [
    // No destination: the list of cars out is on this same screen, so this figure is plain text. Out is on
    // rent + late returns: a car past its return time is still off the lot.
    {
      key: "vehicles-out",
      label: "Vehicles out",
      value: `${fleet.out}`,
      hint: fleet.late > 0 ? `of ${fleet.total} · ${fleet.late} late` : `of ${fleet.total}`,
    },
    linked(
      {
        key: "pickups",
        label: "Pickups today",
        value: pickups.total.toString(),
        hint: `${pickups.pickedUp} picked up · ${pickups.toGo} to go`,
      },
      moduleIdToPath("book"),
      "Open Bookings",
    ),
    linked(
      {
        key: "returns",
        label: "Returns today",
        value: returns.total.toString(),
        hint: `${returns.completed} completed · ${returns.toGo} to go`,
      },
      moduleIdToPath("book"),
      "Open Bookings",
    ),
    linked(
      {
        key: "collected",
        label: "Collected today",
        value: formatCurrency(todayRevenue),
        hint: format(today, "MMM d"),
      },
      // Vault reads `view`, not `tab`.
      moduleIdToPath("vault", { view: "payments" }),
      "Open Vault payments",
    ),
  ];

  return <KpiRail label="Today" items={items} />;
};
