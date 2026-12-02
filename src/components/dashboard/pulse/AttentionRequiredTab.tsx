import { useState } from "react";
import { Badge } from "@/components/ui/badge";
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
import { lateReturnsAt, pickupsAwaitingCheckoutAt } from "@/lib/fleetMetrics";
import { 
  AlertTriangle, 
  Clock, 
  CreditCard,
  FileWarning,
  Wrench,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  User,
  ClipboardList
} from "lucide-react";
import { isPast, isToday, isTomorrow, addDays, isWithinInterval, format } from "date-fns";
import { formatCurrency } from "@/lib/utils";

interface AlertItem {
  id: string;
  label: string;
  sublabel?: string;
  onClick: () => void;
}

interface AlertCategory {
  id: string;
  label: string;
  icon: typeof AlertTriangle;
  count: number;
  color: string;
  bgColor: string;
  action: () => void;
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
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);

  // Late returns and pending pickups come from src/lib/fleetMetrics.ts: the same late-return list as
  // Happening Now, and a booking is never counted in both buckets (a stale booking used to be both).
  const now = new Date();
  const lateReturns = lateReturnsAt(bookings, now);
  const pendingPickups = pickupsAwaitingCheckoutAt(bookings, now);

  // Payments still to be collected. `pending` is not yet overdue, so the row is labelled "Unpaid".
  const unpaidPayments = payments.filter(p =>
    p.payment_status === 'pending' || p.payment_status === 'overdue'
  );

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
      label: 'Late Returns', 
      icon: Clock, 
      count: lateReturns.length, 
      color: 'text-destructive',
      bgColor: 'bg-destructive/10',
      action: () => navigate(moduleIdToPath("book")),
      items: lateReturns.slice(0, 5).map(b => {
        const vehicle = vehicles.find(v => v.id === b.vehicle_id);
        return {
          id: b.id,
          label: vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown Vehicle',
          sublabel: `${b.customer_name} • Due ${format(new Date(b.end_date), 'MMM d')}`,
          onClick: () => navigate(moduleIdToPath("book", { bookingId: b.id }))
        };
      })
    },
    { 
      id: 'pickups', 
      label: 'Pending Pickups', 
      icon: AlertTriangle, 
      count: pendingPickups.length, 
      color: 'text-warning',
      bgColor: 'bg-warning/10',
      action: () => navigate(moduleIdToPath("book")),
      items: pendingPickups.slice(0, 5).map(b => {
        const vehicle = vehicles.find(v => v.id === b.vehicle_id);
        return {
          id: b.id,
          label: vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown Vehicle',
          sublabel: `${b.customer_name} • ${format(new Date(b.start_date), 'h:mm a')}`,
          onClick: () => navigate(moduleIdToPath("book", { bookingId: b.id }))
        };
      })
    },
    { 
      id: 'payments', 
      label: 'Unpaid Payments', 
      icon: CreditCard, 
      count: unpaidPayments.length, 
      color: 'text-warning',
      bgColor: 'bg-warning/10',
      // Vault reads `view`; a single payment opens on its booking's payment record.
      action: () => navigate(moduleIdToPath("vault", { view: "payments" })),
      items: unpaidPayments.slice(0, 5).map(p => {
        const booking = bookings.find(b => b.id === p.booking_id);
        return {
          id: p.id,
          label: formatCurrency(p.amount || 0),
          sublabel: booking?.customer_name || 'Unknown Customer',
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
      label: 'Overdue Tasks', 
      icon: ClipboardList, 
      count: overdueTasks.length, 
      color: 'text-destructive',
      bgColor: 'bg-destructive/10',
      // Tasks live in Fleet → Maintenance (MotorIQ is pricing and has no task view).
      action: () => navigate(moduleIdToPath("fleet", { tab: "maintenance" })),
      items: overdueTasks.slice(0, 5).map(t => {
        const vehicle = vehicles.find(v => v.id === t.vehicle_id);
        return {
          id: t.id,
          label: `${t.task_type}: ${vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown'}`,
          sublabel: t.due_at ? `Due ${format(new Date(t.due_at), 'MMM d')}` : 'No due date',
          onClick: () => navigate(moduleIdToPath("fleet", { tab: "maintenance", taskId: t.id }))
        };
      })
    },
    { 
      id: 'overdue_wo', 
      label: 'Overdue Work Orders', 
      icon: Wrench, 
      count: overdueOrders.length, 
      color: 'text-destructive',
      bgColor: 'bg-destructive/10',
      action: () => navigate(moduleIdToPath("fleet", { tab: "maintenance" })),
      items: overdueOrders.slice(0, 5).map(wo => {
        const vehicle = vehicles.find(v => v.id === wo.vehicle_id);
        return {
          id: wo.id,
          label: wo.title,
          sublabel: `${vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown'} • Due ${wo.due_at ? format(new Date(wo.due_at), 'MMM d') : 'N/A'}`,
          onClick: () => navigate(moduleIdToPath("fleet", { tab: "maintenance", workOrderId: wo.id }))
        };
      })
    },
    { 
      id: 'blocked_wo', 
      label: 'Blocked Work Orders', 
      icon: AlertTriangle, 
      count: blockedOrders.length, 
      color: 'text-warning',
      bgColor: 'bg-warning/10',
      action: () => navigate(moduleIdToPath("fleet", { tab: "maintenance" })),
      items: blockedOrders.slice(0, 5).map(wo => {
        const vehicle = vehicles.find(v => v.id === wo.vehicle_id);
        return {
          id: wo.id,
          label: wo.title,
          sublabel: `${vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown'} • ${wo.status === 'blocked_parts' ? 'Waiting on parts' : 'Waiting on vendor'}`,
          onClick: () => navigate(moduleIdToPath("fleet", { tab: "maintenance", workOrderId: wo.id }))
        };
      })
    },
    { 
      id: 'docs', 
      label: 'Expiring Docs', 
      icon: FileWarning, 
      count: expiringDocs.length, 
      color: 'text-muted-foreground',
      bgColor: 'bg-muted/50',
      action: () => navigate(moduleIdToPath("customers")),
      items: expiringDocs.slice(0, 5).map(c => ({
        id: c.id,
        label: c.full_name,
        sublabel: c.license_expiry ? `License expires ${format(new Date(c.license_expiry), 'MMM d')}` : 'Insurance expiring',
        onClick: () => navigate(moduleIdToPath("customers", { customerId: c.id }))
      }))
    },
    { 
      id: 'maintenance', 
      label: 'Maintenance Due', 
      icon: Wrench, 
      count: maintenanceDue.length, 
      color: 'text-muted-foreground',
      bgColor: 'bg-muted/50',
      action: () => navigate(moduleIdToPath("fleet", { tab: "maintenance" })),
      items: maintenanceDue.slice(0, 5).map(m => {
        const vehicle = vehicles.find(v => v.id === m.vehicle_id);
        return {
          id: m.id,
          label: vehicle ? `${vehicle.make} ${vehicle.model}` : 'Unknown Vehicle',
          sublabel: `${m.maintenance_type} • ${format(new Date(m.scheduled_date), 'MMM d')}`,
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
      <Card className="p-8 text-center">
        <CheckCircle2 className="h-12 w-12 text-success mx-auto mb-4" aria-hidden="true" />
        <h2 className="text-lg font-semibold mb-2">All Clear</h2>
        <p className="text-sm text-muted-foreground">No items require your attention right now.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Summary header: the total is stated once */}
      <Card className="p-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-warning/10">
            <AlertTriangle className="h-5 w-5 text-warning" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-semibold">
              {totalAlerts} {totalAlerts === 1 ? "Item Needs" : "Items Need"} Attention
            </h2>
            <p className="text-sm text-muted-foreground">Review and resolve these issues</p>
          </div>
        </div>
      </Card>

      {/* Category cards */}
      <div className="grid gap-3">
        {categories.map((category) => {
          const Icon = category.icon;
          const isExpanded = expandedCategory === category.id;
          
          return (
            <Card key={category.id} className="overflow-hidden">
              {/* Category header */}
              <button
                type="button"
                onClick={() => toggleCategory(category.id)}
                aria-expanded={isExpanded}
                aria-controls={`attention-${category.id}`}
                className={`w-full flex items-center justify-between gap-2 px-4 py-3 min-h-11 ${category.bgColor} hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`h-5 w-5 ${category.color}`} aria-hidden="true" />
                  <span className="font-medium">{category.label}</span>
                  <Badge variant="secondary" className="text-xs">
                    {category.count}
                  </Badge>
                </div>
                <div className="flex items-center gap-2">
                  {isExpanded ? (
                    <ChevronDown className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                  )}
                </div>
              </button>

              {/* Expanded items */}
              {isExpanded && category.items.length > 0 && (
                <div id={`attention-${category.id}`} className="p-3 space-y-2 bg-background">
                  {category.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      className="w-full flex items-center justify-between p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{item.label}</p>
                        {item.sublabel && (
                          <p className="text-xs text-muted-foreground truncate">{item.sublabel}</p>
                        )}
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0 ml-2" aria-hidden="true" />
                    </button>
                  ))}
                  {category.count > 5 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full min-h-10"
                      onClick={category.action}
                    >
                      View all {category.count} {category.label.toLowerCase()}
                    </Button>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
};
