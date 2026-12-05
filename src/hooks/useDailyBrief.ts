import { useMemo } from 'react';
import { useLocationFilteredFleet } from '@/hooks/useLocationFilteredFleet';
import { useFleetTasks, type VehicleTask } from '@/hooks/useFleetTasks';
import { useFleetAIInsight } from '@/hooks/useFleetAIInsight';
import { useUserRole, type AppRole } from '@/hooks/useUserRole';
import { useProfile } from '@/hooks/useProfile';
import { useMoney } from '@/hooks/useMoney';
import { moduleIdToPath } from '@/lib/moduleRoutes';
import { NEVER_PICKED_UP_VIEW } from '@/lib/todaysBookings';
import { vehicleDisplayName } from '@/lib/vehicleDisplayName';
import {
  outstandingBalances,
  type BalanceBookingInput,
  type BalancePaymentInput,
} from '@/lib/outstandingBalances';
import {
  fleetStatusCounts,
  lateReturnsAt,
  neverPickedUpAt,
  pickupsOnDay,
  returnsOnDay,
  sumBookedForPickupsOn,
  sumCollectedOnDay,
} from '@/lib/fleetMetrics';

/**
 * useDailyBrief — deterministic "what's happening in my fleet today" facts.
 *
 * Numbers are computed locally from already-loaded fleet/task data so they are
 * exact, free, and instant (they must match Pulse/Bookings). The AI narrative
 * layer (daily-brief-narrative edge fn) only ever rephrases these facts; it
 * never produces figures of its own.
 */

export type IssueSeverity = 'high' | 'medium' | 'low';

export type IssueCategory =
  | 'booking'
  | 'payment'
  | 'task'
  | 'maintenance'
  | 'damage'
  | 'pricing';

export interface DailyBriefIssue {
  id: string;
  severity: IssueSeverity;
  category: IssueCategory;
  title: string;
  detail?: string;
  /** Module id for click-through via onModuleClick (e.g. 'book', 'fleet'). */
  module?: string;
  /** Ids for deep-link / one-tap actions in the UI. */
  meta?: Record<string, string | number | null | undefined>;
}

export interface DailyBriefMetric {
  key: string;
  label: string;
  count: number;
  amount?: number;
  module?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger';
}

export interface DailyBriefFacts {
  greetingName: string;
  companyName?: string;
  dateLabel: string;
  role: AppRole | null;

  // Operational punch-list counts (today)
  /** On rent at this instant (the rental has started and its end has not passed). */
  onRent: number;
  /** Off the lot: on rent plus late returns — the same "out" as Pulse (`fleetStatusCounts`). */
  out: number;
  pickupsToday: number;
  returnsToday: number;
  /** Checked out and past the return time (`lateReturnsAt`). */
  overdueReturns: number;
  /** Still confirmed, dates passed, no check-out (`neverPickedUpAt`): bookings to close, not cars out. */
  neverPickedUp: number;
  newBookings24h: number;
  pendingConfirmations: number;
  openTasks: number;
  overdueTasks: number;
  utilization: number;

  // Money — separated so callers never conflate "booked" (leading) with "collected" (cash)
  bookedToday: number;
  collectedToday: number;
  outstandingBalance: number;

  // Ranked attention list + headline metrics
  issues: DailyBriefIssue[];
  metrics: DailyBriefMetric[];

  loading: boolean;
  /** True when nothing needs attention — drives the "All clear" empty state. */
  isClear: boolean;
}

/** Minimal shapes this hook reads (fleet context types are intentionally loose). */
interface BriefBooking {
  id: string;
  status: string | null;
  start_date: string;
  end_date: string;
  total_value: number | null;
  balance_due: number | null;
  vehicle_id: string | null;
  vehicle_name: string | null;
  customer_name: string;
  created_at: string | null;
}

interface BriefVehicle {
  id: string;
  name: string | null;
  make: string | null;
  model: string | null;
  year: number | null;
  status?: string | null;
}

interface BriefDamageClaim {
  id: string;
  claim_status: string | null;
}

interface BriefMaintenance {
  id: string;
  status: string | null;
}

const SEVERITY_RANK: Record<IssueSeverity, number> = { high: 3, medium: 2, low: 1 };

const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export { NEVER_PICKED_UP_VIEW };

/**
 * Where the "N bookings never picked up" row leads when there are several: Bookings filtered to them.
 * The brief's `module` goes to the dashboard's module switch, which resolves it with `moduleIdToPath`;
 * a path segment with its query ("bookings?view=…") resolves there as well as a bare module id.
 */
export const NEVER_PICKED_UP_LINK = moduleIdToPath('book', { view: NEVER_PICKED_UP_VIEW }).slice('/dashboard/'.length);

/**
 * The brief's "N balances outstanding · amount" row, from the same rule as Bookings → Payments
 * (src/lib/outstandingBalances.ts), so its count and sum match that page's summary row. The booking it
 * opens is the first one in that page's list.
 */
export const outstandingBriefIssue = (
  bookings: readonly BalanceBookingInput[],
  payments: readonly BalancePaymentInput[],
  now: Date,
  money: (value: number) => string,
): DailyBriefIssue | null => {
  const { owed, total } = outstandingBalances(bookings, payments, now);
  if (owed.length === 0) return null;
  const n = owed.length;
  return {
    id: 'outstanding-balance',
    severity: 'high',
    category: 'payment',
    title: `${n} ${n === 1 ? 'balance' : 'balances'} outstanding · ${money(Math.round(total))}`,
    module: 'book',
    meta: { bookingId: owed[0]?.id, amount: Math.round(total), count: n },
  };
};

interface FleetBriefBooking {
  id: string;
  status?: string | null;
  start_date: string;
  end_date: string;
  vehicle_id?: string | null;
  customer_name?: string | null;
}

/**
 * The brief's fleet figures, from the same helpers as Pulse (src/lib/fleetMetrics.ts): the out /
 * available / maintenance split, late returns (cars that went out and are not back) and bookings never
 * picked up (confirmed, dates passed, no check-out). Utilization is cars out ÷ operational fleet.
 */
export const briefFleetFacts = <B extends FleetBriefBooking>(
  vehicles: readonly { id: string; status?: string | null }[],
  bookings: B[],
  at: Date,
) => {
  const counts = fleetStatusCounts(vehicles, bookings, at);
  return {
    counts,
    utilization: counts.outPct,
    lateReturns: lateReturnsAt(bookings, at),
    neverPickedUp: neverPickedUpAt(bookings, at),
  };
};

/**
 * The brief's rows for late returns (needs you now) and never-picked-up bookings (heads-up: no car is
 * out, the booking needs closing or cancelling — Pulse's "Never picked up" row).
 */
export const fleetBriefIssues = <B extends FleetBriefBooking>(
  lateReturns: readonly B[],
  neverPickedUp: readonly B[],
  vehicleLabel: (b: B) => string,
): DailyBriefIssue[] => {
  const names = (list: readonly B[]) =>
    list
      .slice(0, 3)
      .map((b) => `${vehicleLabel(b)} (${b.customer_name ?? ''})`)
      .join(', ');
  const issues: DailyBriefIssue[] = [];
  if (lateReturns.length > 0) {
    const n = lateReturns.length;
    issues.push({
      id: 'overdue-returns',
      severity: 'high',
      category: 'booking',
      title: `${n} ${n === 1 ? 'return' : 'returns'} overdue`,
      detail: names(lateReturns),
      module: 'book',
      meta: { bookingId: lateReturns[0]?.id },
    });
  }
  if (neverPickedUp.length > 0) {
    const n = neverPickedUp.length;
    issues.push({
      id: 'never-picked-up',
      severity: 'medium',
      category: 'booking',
      title: `${n} ${n === 1 ? 'booking' : 'bookings'} never picked up`,
      detail: names(neverPickedUp),
      // One booking opens it; several open Bookings filtered to them ("Needs closing").
      module: NEVER_PICKED_UP_LINK,
      meta: { bookingId: neverPickedUp[0]?.id, count: n },
    });
  }
  return issues;
};

export const useDailyBrief = (): DailyBriefFacts => {
  const fleet = useLocationFilteredFleet();
  const { tasks, loading: tasksLoading } = useFleetTasks();
  const { role } = useUserRole();
  const { profile } = useProfile();
  const aiInsight = useFleetAIInsight();
  const { money } = useMoney();

  const bookings = fleet.bookings as unknown as BriefBooking[];
  const vehicles = fleet.vehicles as unknown as BriefVehicle[];
  const payments = (fleet as unknown as {
    payments?: Array<BalancePaymentInput & { transaction_date?: string | null }>;
  }).payments || [];
  const damageClaims = fleet.damageClaims as unknown as BriefDamageClaim[];
  const maintenance = fleet.maintenance as unknown as BriefMaintenance[];
  const openTasksList: VehicleTask[] = tasks;
  const fleetLoading = fleet.loading;

  // One name per car, as on Bookings and Fleet: the fleet's name first, the booking's stored name second
  // (src/lib/vehicleDisplayName.ts).
  const vehicleLabel = useMemo(() => {
    const byId = new Map(vehicles.map((v) => [v.id, v]));
    return (booking: BriefBooking) =>
      vehicleDisplayName(booking.vehicle_id ? byId.get(booking.vehicle_id) : undefined, booking.vehicle_name);
  }, [vehicles]);

  return useMemo<DailyBriefFacts>(() => {
    const now = new Date();
    const today = startOfDay(now);

    // Out / late / never picked up — the same split as Pulse.
    const fleetFacts = briefFleetFacts(vehicles, bookings, now);
    const { counts: fleetCounts, utilization, lateReturns, neverPickedUp } = fleetFacts;

    const pickupsTodayList = pickupsOnDay(bookings, today);
    const returnsTodayList = returnsOnDay(bookings, today);

    const newBookings24hList = bookings.filter((b) => {
      if (!b.created_at) return false;
      return now.getTime() - new Date(b.created_at).getTime() <= 24 * 60 * 60 * 1000;
    });

    const marketplaceRequestList = bookings.filter((b) => b.status === 'requested');
    const pendingConfirmationList = bookings.filter(
      (b) => b.status === 'pending' || b.status === 'pending_documents' || b.status === 'pending_payment',
    );

    // What the operator is still owed: the same rule (and the same figures) as Bookings → Payments.
    const outstandingIssue = outstandingBriefIssue(
      bookings as unknown as BalanceBookingInput[],
      payments,
      now,
      money,
    );
    const outstandingBalance = Number(outstandingIssue?.meta?.amount ?? 0);

    const bookedToday = sumBookedForPickupsOn(bookings, today);
    const collectedToday = sumCollectedOnDay(payments, today);

    // Tasks
    const openTaskList = openTasksList.filter(
      (t) => t.status === 'pending' || t.status === 'in_progress',
    );
    const overdueTaskList = openTaskList.filter((t) => t.due_at && new Date(t.due_at) < now);
    const urgentOpenTasks = openTaskList.filter((t) => t.priority === 'urgent');

    // Damage + maintenance
    const openDamageList = damageClaims.filter((c) => c.claim_status === 'open');
    const scheduledMaintenance = maintenance.filter(
      (m) => m.status === 'scheduled' || m.status === 'in_progress',
    );

    // ---- Ranked attention list ----
    const issues: DailyBriefIssue[] = [];

    if (marketplaceRequestList.length > 0) {
      const n = marketplaceRequestList.length;
      issues.push({
        id: 'marketplace-requests',
        severity: 'high',
        category: 'booking',
        title: `${n} marketplace ${n === 1 ? 'request' : 'requests'} awaiting review`,
        detail: marketplaceRequestList
          .slice(0, 3)
          .map((b) => `${vehicleLabel(b)} (${b.customer_name})`)
          .join(', '),
        module: 'book',
        meta: { bookingId: marketplaceRequestList[0]?.id },
      });
    }

    issues.push(...fleetBriefIssues(lateReturns, neverPickedUp, vehicleLabel));

    if (overdueTaskList.length > 0) {
      const n = overdueTaskList.length;
      issues.push({
        id: 'overdue-tasks',
        severity: 'high',
        category: 'task',
        title: `${n} ${n === 1 ? 'task' : 'tasks'} overdue`,
        detail: overdueTaskList.slice(0, 3).map((t) => t.title).join(', '),
        module: 'fleet',
        meta: { taskId: overdueTaskList[0]?.id },
      });
    }

    if (outstandingIssue) issues.push(outstandingIssue);

    if (pendingConfirmationList.length > 0) {
      const n = pendingConfirmationList.length;
      issues.push({
        id: 'pending-confirmations',
        severity: 'medium',
        category: 'booking',
        title: `${n} ${n === 1 ? 'booking needs' : 'bookings need'} confirming`,
        detail: pendingConfirmationList
          .slice(0, 3)
          .map((b) => `${vehicleLabel(b)} (${b.customer_name})`)
          .join(', '),
        module: 'book',
        meta: { bookingId: pendingConfirmationList[0]?.id },
      });
    }

    if (urgentOpenTasks.length > 0) {
      const n = urgentOpenTasks.length;
      issues.push({
        id: 'urgent-tasks',
        // Urgent is urgent: the same mark as overdue tasks, not the "heads-up" dot.
        severity: 'high',
        category: 'task',
        title: `${n} urgent ${n === 1 ? 'task' : 'tasks'}`,
        detail: urgentOpenTasks.slice(0, 3).map((t) => t.title).join(', '),
        module: 'fleet',
        meta: { taskId: urgentOpenTasks[0]?.id },
      });
    }

    if (openDamageList.length > 0) {
      const n = openDamageList.length;
      issues.push({
        id: 'open-damage',
        severity: 'medium',
        category: 'damage',
        title: `${n} open damage ${n === 1 ? 'claim' : 'claims'}`,
        module: 'vault',
        meta: { damageClaimId: openDamageList[0]?.id },
      });
    }

    if (scheduledMaintenance.length > 0) {
      const n = scheduledMaintenance.length;
      issues.push({
        id: 'maintenance',
        severity: 'low',
        category: 'maintenance',
        title: `${n} ${n === 1 ? 'vehicle' : 'vehicles'} in service`,
        module: 'fleet',
      });
    }

    if (aiInsight) {
      issues.push({
        id: 'pricing-opportunity',
        severity: 'low',
        category: 'pricing',
        title: `Raise ${aiInsight.vehicleName} rate ${aiInsight.suggestedIncreasePercent}% · about ${money(aiInsight.estimatedExtraRevenue)} over ${aiInsight.openDays} open ${aiInsight.openDays === 1 ? 'day' : 'days'}`,
        module: 'motoriq',
        meta: { vehicleId: aiInsight.vehicleId },
      });
    }


    issues.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);

    const metrics: DailyBriefMetric[] = [
      { key: 'out', label: 'Out now', count: fleetCounts.out, module: 'fleet', tone: 'default' },
      { key: 'pickupsToday', label: 'Going out today', count: pickupsTodayList.length, amount: bookedToday, module: 'book', tone: 'success' },
      { key: 'returnsToday', label: 'Coming in today', count: returnsTodayList.length, module: 'book', tone: 'default' },
      { key: 'newBookings', label: 'New (24h)', count: newBookings24hList.length, module: 'book', tone: 'success' },
      { key: 'openTasks', label: 'Open tasks', count: openTaskList.length, module: 'fleet', tone: overdueTaskList.length > 0 ? 'warning' : 'default' },
      { key: 'utilization', label: 'Utilization', count: utilization, module: 'pulse', tone: 'default' },
    ];

    const fleetReady = !fleetLoading && !tasksLoading;

    return {
      greetingName: profile?.full_name?.split(' ')[0] || 'there',
      companyName: profile?.company_name || undefined,
      dateLabel: now.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      }),
      role,

      onRent: fleetCounts.onRent,
      out: fleetCounts.out,
      pickupsToday: pickupsTodayList.length,
      returnsToday: returnsTodayList.length,
      overdueReturns: lateReturns.length,
      neverPickedUp: neverPickedUp.length,
      newBookings24h: newBookings24hList.length,
      pendingConfirmations: pendingConfirmationList.length,
      openTasks: openTaskList.length,
      overdueTasks: overdueTaskList.length,
      utilization,

      bookedToday,
      collectedToday,
      outstandingBalance,

      issues,
      metrics,

      loading: !fleetReady,
      isClear: fleetReady && issues.length === 0,
    };
  }, [
    bookings,
    vehicles,
    payments,
    money,
    damageClaims,
    maintenance,
    openTasksList,
    role,
    profile,
    aiInsight,
    fleetLoading,
    tasksLoading,
    vehicleLabel,
  ]);
};
