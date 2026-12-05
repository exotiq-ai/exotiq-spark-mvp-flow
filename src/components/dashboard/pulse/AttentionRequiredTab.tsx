import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { useRealtimeTable } from "@/hooks/useRealtimeTable";
import { useFleet } from "@/contexts/FleetContext";
import { useTeam } from "@/contexts/TeamContext";
import { useFleetTasks } from "@/hooks/useFleetTasks";
import { useWorkOrders } from "@/hooks/useWorkOrders";
import { useNavigate } from "react-router-dom";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import { lateReturnsAt, neverPickedUpAt, pickupsAwaitingCheckoutAt } from "@/lib/fleetMetrics";
import {
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  type LucideIcon,
} from "lucide-react";
import { isPast, isToday, isTomorrow, addDays, isWithinInterval, format } from "date-fns";
import { unpaidPaymentRequests } from "@/lib/vaultPayments";
import { useMoney } from "@/hooks/useMoney";
import { sentenceCase } from "@/lib/statusLabels";
import { EmptyState } from "@/components/common/EmptyState";
import { ATTENTION_ICONS } from "./attentionIcons";

interface AlertItem {
  id: string;
  label: string;
  sublabel?: string;
  onClick: () => void;
}

interface AlertCategory {
  id: string;
  label: string;
  icon: LucideIcon;
  count: number;
  color: string;
  action: () => void;
  /** Where `action` really lands, said on the button: none of these destinations is pre-filtered. */
  destination: string;
  /** One sentence at the top of the opened row: what the count is and what to do. */
  description?: string;
  items: AlertItem[];
}

export const AttentionRequiredTab = () => {
  const { bookings, vehicles, payments, maintenance, customers } = useLocationFilteredFleet();
  const { refreshMaintenance } = useFleet();
  const { currentTeam } = useTeam();
  const { tasks } = useFleetTasks();
  const { overdueOrders, blockedOrders } = useWorkOrders();

  useRealtimeTable('maintenance_schedules', {
    teamId: currentTeam?.id,
    onUpdate: refreshMaintenance,
  });

  const navigate = useNavigate();
  const { money } = useMoney();
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);

  // Late returns, never-picked-up bookings and pending pickups come from src/lib/fleetMetrics.ts: the same
  // late-return list as Happening Now, and a booking is in at most one bucket. A late return is a car that
  // went out and is not back; a confirmed booking whose dates passed without a check-out is paperwork to close.
  const now = new Date();
  const lateReturns = lateReturnsAt(bookings, now);
  const neverPickedUp = neverPickedUpAt(bookings, now);
  const pendingPickups = pickupsAwaitingCheckoutAt(bookings, now);

  // Payment requests not yet paid (src/lib/vaultPayments.ts). Not the same count as Vault's "Balance due",
  // which counts open bookings with money owed, so the row is named for what it counts.
  const unpaidPayments = unpaidPaymentRequests(payments);

  // Expiring documents
  const expiringDocs = customers.filter(c => {
    const licenseExpiry = c.license_expiry ? new Date(c.license_expiry) : null;
    const insuranceExpiry = c.insurance_expiry ? new Date(c.insurance_expiry) : null;
    const soon = addDays(new Date(), 7);
    return (licenseExpiry && isWithinInterval(licenseExpiry, { start: new Date(), end: soon })) ||
           (insuranceExpiry && isWithinInterval(insuranceExpiry, { start: new Date(), end: soon }));
  });

  // Maintenance due
  const maintenanceDue = maintenance.filter(m => {
    const scheduledDate = new Date(m.scheduled_date);
    return m.status !== 'completed' && (isToday(scheduledDate) || isTomorrow(scheduledDate) || isPast(scheduledDate));
  });

  // Overdue tasks
  const overdueTasks = tasks.filter(t => {
    if (t.status === 'completed') return false;
    if (!t.due_at) return false;
    return isPast(new Date(t.due_at));
  });

  const categories: AlertCategory[] = [
    { 
      id: 'late', 
      label: 'Late returns', 
      icon: ATTENTION_ICONS['late'], 
      count: lateReturns.length, 
      color: 'text-destructive-text',
      action: () => navigate(moduleIdToPath("book")),
      destination: 'Bookings',
      items: lateReturns.slice(0, 5).map(b => {
        const vehicle = vehicles.find(v => v.id === b.vehicle_id);
        return {
          id: b.id,
          label: vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown vehicle',
          sublabel: `${b.customer_name} · Due ${format(new Date(b.end_date), 'MMM d, yyyy')}`,
          onClick: () => navigate(moduleIdToPath("book", { bookingId: b.id }))
        };
      })
    },
    {
      id: 'never-picked-up',
      // Short enough for one line on a phone; what to do is the opened row's first line.
      label: 'Never picked up',
      description: 'No check-out was recorded and the dates have passed. Close or cancel these bookings.',
      icon: ATTENTION_ICONS['never-picked-up'],
      count: neverPickedUp.length,
      color: 'text-warning-text',
      action: () => navigate(moduleIdToPath("book")),
      destination: 'Bookings',
      items: neverPickedUp.slice(0, 5).map(b => {
        const vehicle = vehicles.find(v => v.id === b.vehicle_id);
        return {
          id: b.id,
          label: vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown vehicle',
          sublabel: `${b.customer_name} · Was due out ${format(new Date(b.start_date), 'MMM d, yyyy')}, no check-out recorded`,
          onClick: () => navigate(moduleIdToPath("book", { bookingId: b.id }))
        };
      })
    },
    { 
      id: 'pickups', 
      label: 'Pending pickups', 
      icon: ATTENTION_ICONS['pickups'], 
      count: pendingPickups.length, 
      color: 'text-warning-text',
      action: () => navigate(moduleIdToPath("book")),
      destination: 'Bookings',
      items: pendingPickups.slice(0, 5).map(b => {
        const vehicle = vehicles.find(v => v.id === b.vehicle_id);
        return {
          id: b.id,
          label: vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown vehicle',
          sublabel: `${b.customer_name} · ${format(new Date(b.start_date), 'h:mm a')}`,
          onClick: () => navigate(moduleIdToPath("book", { bookingId: b.id }))
        };
      })
    },
    { 
      id: 'payments', 
      label: 'Unpaid payment requests',
      description: "Payment requests sent and not yet paid. Vault's balance due counts every open booking that still owes money, so it can be higher.",
      icon: ATTENTION_ICONS['payments'], 
      count: unpaidPayments.length, 
      color: 'text-warning-text',
      // Vault reads `view`, and its Payment history reads `filter`: the link opens on these same requests
      // (one rule, unpaidPaymentRequests), not on every open booking. A single payment opens on its booking.
      action: () => navigate(moduleIdToPath("vault", { view: "payments", filter: "requests" })),
      destination: 'Vault payments',
      items: unpaidPayments.slice(0, 5).map(p => {
        const booking = bookings.find(b => b.id === p.booking_id);
        return {
          id: p.id,
          label: money(p.amount || 0),
          sublabel: booking?.customer_name || 'Unknown customer',
          onClick: () => navigate(
            p.booking_id
              ? moduleIdToPath("book", { paymentBookingId: p.booking_id })
              : moduleIdToPath("vault", { view: "payments" }),
          )
        };
      })
    },
    { 
      id: 'tasks', 
      label: 'Overdue tasks', 
      icon: ATTENTION_ICONS['tasks'], 
      count: overdueTasks.length, 
      color: 'text-destructive-text',
      // Tasks live in Fleet → Maintenance (MotorIQ is pricing and has no task view).
      action: () => navigate(moduleIdToPath("fleet", { tab: "maintenance" })),
      destination: 'Fleet maintenance',
      items: overdueTasks.slice(0, 5).map(t => {
        const vehicle = vehicles.find(v => v.id === t.vehicle_id);
        return {
          id: t.id,
          label: `${sentenceCase(t.task_type)}: ${vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown'}`,
          sublabel: t.due_at ? `Due ${format(new Date(t.due_at), 'MMM d, yyyy')}` : 'No due date',
          onClick: () => navigate(moduleIdToPath("fleet", { tab: "maintenance", taskId: t.id }))
        };
      })
    },
    { 
      id: 'overdue_wo', 
      label: 'Overdue work orders', 
      icon: ATTENTION_ICONS['overdue_wo'], 
      count: overdueOrders.length, 
      color: 'text-destructive-text',
      action: () => navigate(moduleIdToPath("fleet", { tab: "maintenance" })),
      destination: 'Fleet maintenance',
      items: overdueOrders.slice(0, 5).map(wo => {
        const vehicle = vehicles.find(v => v.id === wo.vehicle_id);
        return {
          id: wo.id,
          label: wo.title,
          sublabel: `${vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown'} · Due ${wo.due_at ? format(new Date(wo.due_at), 'MMM d, yyyy') : 'no due date'}`,
          onClick: () => navigate(moduleIdToPath("fleet", { tab: "maintenance", workOrderId: wo.id }))
        };
      })
    },
    { 
      id: 'blocked_wo', 
      label: 'Blocked work orders', 
      icon: ATTENTION_ICONS['blocked_wo'], 
      count: blockedOrders.length, 
      color: 'text-warning-text',
      action: () => navigate(moduleIdToPath("fleet", { tab: "maintenance" })),
      destination: 'Fleet maintenance',
      items: blockedOrders.slice(0, 5).map(wo => {
        const vehicle = vehicles.find(v => v.id === wo.vehicle_id);
        return {
          id: wo.id,
          label: wo.title,
          sublabel: `${vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown'} · ${wo.status === 'blocked_parts' ? 'Waiting on parts' : 'Waiting on vendor'}`,
          onClick: () => navigate(moduleIdToPath("fleet", { tab: "maintenance", workOrderId: wo.id }))
        };
      })
    },
    { 
      id: 'docs', 
      label: 'Expiring documents', 
      icon: ATTENTION_ICONS['docs'], 
      count: expiringDocs.length, 
      color: 'text-muted-foreground',
      action: () => navigate(moduleIdToPath("customers")),
      destination: 'Customers',
      items: expiringDocs.slice(0, 5).map(c => ({
        id: c.id,
        label: c.full_name,
        sublabel: c.license_expiry ? `License expires ${format(new Date(c.license_expiry), 'MMM d, yyyy')}` : 'Insurance expiring',
        onClick: () => navigate(moduleIdToPath("customers", { customerId: c.id }))
      }))
    },
    { 
      id: 'maintenance', 
      label: 'Maintenance due', 
      icon: ATTENTION_ICONS['maintenance'], 
      count: maintenanceDue.length, 
      color: 'text-muted-foreground',
      action: () => navigate(moduleIdToPath("fleet", { tab: "maintenance" })),
      destination: 'Fleet maintenance',
      items: maintenanceDue.slice(0, 5).map(m => {
        const vehicle = vehicles.find(v => v.id === m.vehicle_id);
        return {
          id: m.id,
          label: vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown vehicle',
          sublabel: `${sentenceCase(m.maintenance_type)} · ${format(new Date(m.scheduled_date), 'MMM d, yyyy')}`,
          onClick: () => navigate(moduleIdToPath("fleet", { tab: "maintenance" }))
        };
      })
    },
  ].filter(cat => cat.count > 0);

  const totalAlerts = categories.reduce((sum, cat) => sum + cat.count, 0);

  const toggleCategory = (categoryId: string) => {
    setExpandedCategory(expandedCategory === categoryId ? null : categoryId);
  };

  if (totalAlerts === 0) {
    return (
      <EmptyState icon={CheckCircle2} title="All clear" description="No items require your attention right now." />
    );
  }

  return (
    <div className="space-y-3">
      {/* The total is stated once, as the heading of the list */}
      <div>
        <h2 className="text-lg font-semibold">
          <span className="tabular-nums">{totalAlerts}</span> {totalAlerts === 1 ? "item needs" : "items need"} attention
        </h2>
        <p className="text-sm text-muted-foreground">Open a row to see what is behind the count.</p>
      </div>

      {/* One surface, one row per kind of problem. Severity is the colour of the icon and the count. */}
      <Card variant="flat" className="overflow-hidden">
        <ul className="divide-y divide-border/60">
        {categories.map((category) => {
          const Icon = category.icon;
          const isExpanded = expandedCategory === category.id;
          
          return (
            <li key={category.id}>
              <button
                type="button"
                onClick={() => toggleCategory(category.id)}
                aria-expanded={isExpanded}
                aria-controls={`attention-${category.id}`}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 min-h-12 text-left hover:bg-muted/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon className={`h-5 w-5 shrink-0 ${category.color}`} aria-hidden="true" />
                  {/* The label wraps rather than being cut ("Unpaid payment reques…" on a phone). */}
                  <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{category.label}</span>
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className={`text-base font-semibold tabular-nums ${category.color}`}>{category.count}</span>
                  {isExpanded ? (
                    <ChevronDown className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                  )}
                </span>
              </button>

              {/* Expanded items: plain rows under the category, on the same surface */}
              {isExpanded && category.items.length > 0 && (
                <div id={`attention-${category.id}`} className="border-t border-border/60 bg-muted/30 pl-12 pr-2">
                  {category.description && (
                    <p className="py-2 pr-2 text-xs text-muted-foreground">{category.description}</p>
                  )}
                  <ul className="divide-y divide-border/60">
                  {category.items.map((item) => (
                    <li key={item.id}>
                    <button
                      type="button"
                      onClick={item.onClick}
                      className="w-full flex min-h-11 items-center justify-between rounded-md py-2 pr-2 text-left hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="row-title text-sm truncate">{item.label}</p>
                        {item.sublabel && (
                          <p className="text-xs text-muted-foreground truncate tabular-nums">{item.sublabel}</p>
                        )}
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0 ml-2" aria-hidden="true" />
                    </button>
                    </li>
                  ))}
                  </ul>
                  {category.count > 5 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full min-h-10"
                      onClick={category.action}
                    >
                      {/* Says where it goes: the destination lists everything, not only these. */}
                      <span className="tabular-nums">{category.count - 5}</span>&nbsp;more not listed here. Open {category.destination}
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
        </ul>
      </Card>
    </div>
  );
};
