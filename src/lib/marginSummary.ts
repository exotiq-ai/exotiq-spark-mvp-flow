// Margin money rules, shared by the summary (MarginOverview) and the
// attention strip, so they cannot drift apart. Tested in src/test/councilBMargin.test.ts.

// Bookings that count toward margin/P&L. Pending = still a quote → excluded.
// Cancelled/declined → excluded. Everything else (confirmed, active, completed) counts.
export const REVENUE_EXCLUDED_STATUSES = new Set(['pending', 'cancelled', 'declined', 'quote', 'draft']);
export const countsForRevenue = (status: string | null | undefined) =>
  !REVENUE_EXCLUDED_STATUSES.has(String(status ?? '').toLowerCase());

type Amount = number | string | null | undefined;
interface BookingRow { total_value?: Amount; platform_fee_amount?: Amount; status?: string | null }
interface PaymentRow { amount?: Amount; payment_type?: string | null; payment_status?: string | null }
interface ExpenseRow { vehicle_id?: string | null; amount?: Amount; reimbursed_amount?: Amount }
interface PayoutRow { status?: string | null; net_to_partner?: Amount }

export const sumCollected = (payments: readonly PaymentRow[]) =>
  payments
    .filter((p) => p.payment_type !== 'refund' && (p.payment_status === 'completed' || p.payment_status === 'paid' || p.payment_status == null))
    .reduce((s, p) => s + Number(p.amount || 0), 0);

export const sumRefunds = (payments: readonly PaymentRow[]) =>
  payments.filter((p) => p.payment_type === 'refund').reduce((s, p) => s + Math.abs(Number(p.amount || 0)), 0);

export const sumGross = (bookings: readonly BookingRow[]) =>
  bookings.filter((b) => countsForRevenue(b.status)).reduce((s, b) => s + Number(b.total_value || 0), 0);

export const sumPlatformFees = (bookings: readonly BookingRow[]) =>
  bookings.filter((b) => countsForRevenue(b.status)).reduce((s, b) => s + Number(b.platform_fee_amount || 0), 0);

export const sumVehicleExpenses = (expenses: readonly ExpenseRow[]) =>
  expenses
    .filter((e) => e.vehicle_id != null)
    .reduce((s, e) => s + Number(e.amount || 0) - Number(e.reimbursed_amount || 0), 0);

export const sumOverhead = (expenses: readonly ExpenseRow[]) =>
  expenses
    .filter((e) => e.vehicle_id == null)
    .reduce((s, e) => s + Number(e.amount || 0) - Number(e.reimbursed_amount || 0), 0);

/**
 * The Locations, Vehicles and Sources filters: one rule for the period summary and for every list under it
 * (round 9, fable-B R9-1), so the two never disagree on one screen. An empty list means "all".
 */
export interface MarginScope {
  locationIds: readonly string[];
  vehicleIds: readonly string[];
  sources: readonly string[];
}
/** The filters a row without a source follows (a chosen source never removes it). */
type PlaceScope = Pick<MarginScope, 'locationIds' | 'vehicleIds'> & { sources?: readonly string[] };
/** Vehicle id → its location id. */
export type VehicleLocationMap = Readonly<Record<string, string | null | undefined>>;

// Drive Exotiq matches either canonical value; a booking with no source is a direct one.
const canonicalSource = (s: string | null | undefined) => (s === 'drive_exotiq' ? 'marketplace' : s || 'direct');

export const sourceMatches = (source: string | null | undefined, picked: readonly string[]) =>
  picked.length === 0 || picked.map(canonicalSource).includes(canonicalSource(source));

/**
 * Vehicle and location. A row with no vehicle is outside any vehicle filter; a row's location is its own
 * `location_id` when it has one (an overhead expense booked to a location), otherwise its vehicle's.
 */
function inVehicleLocationScope(
  row: { vehicle_id?: string | null; location_id?: string | null },
  scope: PlaceScope,
  vehicleLocations: VehicleLocationMap,
): boolean {
  if (scope.vehicleIds.length && (!row.vehicle_id || !scope.vehicleIds.includes(row.vehicle_id))) return false;
  if (scope.locationIds.length) {
    const loc = row.location_id || (row.vehicle_id ? vehicleLocations[row.vehicle_id] : null);
    if (!loc || !scope.locationIds.includes(loc)) return false;
  }
  return true;
}

/** A booking (or a deposit, which is a booking's): its car decides vehicle and location; its source counts. */
export const bookingInScope = (
  b: { vehicle_id: string | null; booking_source: string | null },
  scope: MarginScope,
  vehicleLocations: VehicleLocationMap,
) => inVehicleLocationScope({ vehicle_id: b.vehicle_id }, scope, vehicleLocations) && sourceMatches(b.booking_source, scope.sources);

/** An expense has no source, so the Sources filter keeps every expense. */
export const expenseInScope = (
  e: { vehicle_id: string | null; location_id: string | null },
  scope: PlaceScope,
  vehicleLocations: VehicleLocationMap,
) => inVehicleLocationScope(e, scope, vehicleLocations);

/** A partner payout: its car decides vehicle and location. */
export const payoutInScope = (
  p: { vehicle_id: string | null },
  scope: PlaceScope,
  vehicleLocations: VehicleLocationMap,
) => inVehicleLocationScope({ vehicle_id: p.vehicle_id }, scope, vehicleLocations);

const isPendingPayout = (p: PayoutRow) => p.status === 'pending' || p.status === 'scheduled';

export const sumPendingPayouts = (payouts: readonly PayoutRow[]) =>
  payouts.filter(isPendingPayout).reduce((s, p) => s + Number(p.net_to_partner || 0), 0);

// Real partner obligations (pending + paid), excluding voided — used for net margin
export const sumPartnerPayouts = (payouts: readonly PayoutRow[]) =>
  payouts.filter((p) => p.status !== 'voided' && p.status !== 'cancelled').reduce((s, p) => s + Number(p.net_to_partner || 0), 0);

export type MarginHealthTone = 'success' | 'neutral' | 'warning' | 'destructive';
export interface MarginHealth {
  label: 'Healthy' | 'Steady' | 'Tight' | 'Break-even' | 'Loss' | 'No activity';
  tone: MarginHealthTone;
  /** False only when the operator net is negative. Drives the arrow and the red figure. */
  positive: boolean;
  /** Operator net ÷ gross booked, or null when nothing was booked (a percentage of zero means nothing). */
  marginPct: number | null;
}

/** One health rule for every margin surface: the sign of the net decides loss, never the percentage alone. */
export function marginHealth(operatorNet: number, gross: number): MarginHealth {
  const marginPct = gross > 0 ? (operatorNet / gross) * 100 : null;
  if (operatorNet < 0) return { label: 'Loss', tone: 'destructive', positive: false, marginPct };
  if (marginPct == null) return { label: 'No activity', tone: 'neutral', positive: true, marginPct };
  if (marginPct >= 30) return { label: 'Healthy', tone: 'success', positive: true, marginPct };
  if (marginPct >= 10) return { label: 'Steady', tone: 'neutral', positive: true, marginPct };
  if (marginPct > 0) return { label: 'Tight', tone: 'warning', positive: true, marginPct };
  return { label: 'Break-even', tone: 'neutral', positive: true, marginPct };
}

/** Tailwind text colour (design tokens) for a health tone. `warning-tinted` is the readable warning text colour. */
export const MARGIN_TONE_TEXT: Record<MarginHealthTone, string> = {
  success: 'text-success',
  neutral: 'text-foreground',
  warning: 'text-warning-tinted',
  destructive: 'text-destructive',
};

export interface MarginSummaryInput {
  bookings: readonly BookingRow[];
  payments: readonly PaymentRow[];
  expenses: readonly ExpenseRow[];
  /** Partner payouts created inside the selected period. Only these count against the period's net. */
  payouts: readonly PayoutRow[];
  /** Every pending or scheduled payout, whatever its date. Shown as an obligation, never part of a period's net. */
  pendingPayouts: readonly PayoutRow[];
}

export function marginSummary(input: MarginSummaryInput) {
  const gross = sumGross(input.bookings);
  const collected = sumCollected(input.payments);
  const refunds = sumRefunds(input.payments);
  const outstanding = Math.max(gross - collected - refunds, 0);
  const fees = sumPlatformFees(input.bookings);
  const vehicleExpenses = sumVehicleExpenses(input.expenses);
  const periodPayouts = sumPartnerPayouts(input.payouts);
  const pendingPayoutsAllTime = sumPendingPayouts(input.pendingPayouts);
  const pendingPayoutCount = input.pendingPayouts.filter(isPendingPayout).length;
  const operatorNet = gross - fees - vehicleExpenses - periodPayouts;
  const health = marginHealth(operatorNet, gross);
  const bookingCount = input.bookings.filter((b) => countsForRevenue(b.status)).length;
  return {
    gross,
    collected,
    refunds,
    outstanding,
    fees,
    vehicleExpenses,
    periodPayouts,
    pendingPayoutsAllTime,
    pendingPayoutCount,
    operatorNet,
    marginPct: health.marginPct,
    health,
    bookingCount,
  };
}

export type MarginSummary = ReturnType<typeof marginSummary>;

/**
 * True when the period's charts have nothing to draw, so the five chart cards collapse to one note.
 * It reads the summary's own counts (revenue-bearing bookings, gross) rather than the raw rows: a period
 * holding only cancelled bookings or quotes says "0 bookings" in the summary and must collapse too.
 */
export function marginNothingToChart(
  summary: Pick<MarginSummary, 'bookingCount' | 'gross'>,
  expenseCount: number,
): boolean {
  return summary.bookingCount === 0 && summary.gross === 0 && expenseCount === 0;
}

/** Rows mounted per step in Margin → Payouts. */
export const PAYOUT_PAGE_SIZE = 25;

/** Payouts opens on what still has to be paid when there is any; otherwise on everything. */
export function defaultPayoutStatusFilter(payouts: readonly PayoutRow[]): 'pending' | 'all' {
  return payouts.some((p) => p.status === 'pending') ? 'pending' : 'all';
}

/**
 * What a "Mark paid" run that did not fully succeed did, in one line: "2 of 3 marked paid. 1 failed: <reason>".
 * One payout says only the reason (round 11, opus-B R11-1).
 */
export function markPaidOutcome(paid: number, total: number, reason: string): string {
  if (total === 1) return reason;
  return `${paid} of ${total} marked paid. ${total - paid} failed: ${reason}`;
}

/**
 * Whether Margin draws the period headline over a tab. Partners and Payouts are all-time ledgers with their
 * own summary row; the period figures over them stacked two summaries in two scopes (round 5, sonnet-B R5-3).
 * The same rule decides whether the period filters are offered: they change nothing on those two tabs.
 */
export function showsPeriodSummary(tab: string): boolean {
  return tab !== 'partners' && tab !== 'payouts';
}

/** Why a payout is flagged for a check, in words (shown in the row's details beside "Check amount"). */
export function reconcileNote(note: string | null | undefined): string {
  const text = (note ?? '').trim();
  return text || 'The booking changed after this payout was worked out. Check the amount before paying it.';
}

/**
 * Expense status: only a confirmed expense counts toward P&L. The period summary reads confirmed rows only, and
 * the Expenses list counts by the same rule, so the figure over the list and the list never disagree
 * (round 10, fable-B R10-2, sonnet-B R10-1). The other stored values are 'pending_review' and 'rejected'.
 */
export const COUNTED_EXPENSE_STATUS = 'confirmed';
export const expenseCounts = (e: { status?: string | null }) => e.status === COUNTED_EXPENSE_STATUS;

const UNCOUNTED_EXPENSE_BADGE: Record<string, { label: string; variant: 'warning' | 'neutral' }> = {
  pending_review: { label: 'Pending review', variant: 'warning' },
  rejected: { label: 'Rejected', variant: 'neutral' },
};

/** The badge of an expense the summary does not count; null for a counted one. */
export function uncountedExpenseBadge(status: string | null | undefined): { label: string; variant: 'warning' | 'neutral' } | null {
  if (status === COUNTED_EXPENSE_STATUS) return null;
  return UNCOUNTED_EXPENSE_BADGE[status ?? ''] ?? { label: 'Not confirmed', variant: 'neutral' };
}

/** One quiet line under "Logged in this period" naming what is listed but not counted, or null when nothing is. */
export function uncountedExpenseNote(rows: readonly { status?: string | null }[]): string | null {
  const pending = rows.filter((r) => r.status === 'pending_review').length;
  const rejected = rows.filter((r) => r.status === 'rejected').length;
  const other = rows.filter((r) => !expenseCounts(r) && r.status !== 'pending_review' && r.status !== 'rejected').length;
  const parts = [
    pending ? `${pending} pending review` : null,
    rejected ? `${rejected} rejected` : null,
    other ? `${other} not confirmed` : null,
  ].filter((p): p is string => p !== null);
  if (parts.length === 0) return null;
  const total = pending + rejected + other;
  const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `${joined} ${total === 1 ? 'is' : 'are'} listed but not counted.`;
}

/**
 * A deposit held this long needs releasing or applying. The attention strip counts these (all periods) and the
 * Deposits tab lists the same ones above the period's ledger, so following the strip always shows what it
 * counted (round 10, sonnet-B R10-2).
 */
export const STALE_DEPOSIT_DAYS = 7;
export const staleDepositCutoff = (now: number = Date.now()) =>
  new Date(now - STALE_DEPOSIT_DAYS * 24 * 3600 * 1000).toISOString();

/** The distinct bookings behind held deposit payments: one deposit per booking. */
export const staleDepositBookingIds = (payments: readonly { booking_id?: string | null }[]) =>
  Array.from(new Set(payments.map((p) => p.booking_id).filter((id): id is string => !!id)));
