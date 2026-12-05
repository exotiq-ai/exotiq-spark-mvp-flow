// One status per fleet card. A car used to carry three: an availability chip, a booking-site chip
// and an ops-status line, each with its own colour, and they could contradict each other.
// The rule: what stops the car being rented comes first (retired, out of service, blocked); then the
// ops status the lot team set; then where the car is in its bookings. The booking-site state is
// named only when it is the exception: a car that is hidden from a live site, or reachable by link only.

export type FleetStatusTone = 'success' | 'warning' | 'destructive' | 'primary' | 'muted';

export interface FleetPrimaryStatus {
  label: string;
  tone: FleetStatusTone;
  /** Where the status came from; "ops" means the card should draw the ops icon beside the word. */
  source: 'availability' | 'ops' | 'booking';
}

export interface FleetPrimaryStatusInput {
  isRetired: boolean;
  isOutOfService: boolean;
  /** "Mar 4": when an out-of-service car is expected back. */
  outOfServiceReturnLabel?: string | null;
  isBlocked: boolean;
  blockedReasonLabel?: string | null;
  /** Set ops status (never "not_set"), already resolved to its label and tone. */
  ops?: { label: string; tone: FleetStatusTone } | null;
  hasActiveBooking: boolean;
  hasNextBooking: boolean;
}

export function fleetPrimaryStatus(input: FleetPrimaryStatusInput): FleetPrimaryStatus {
  if (input.isRetired) return { label: 'Retired', tone: 'muted', source: 'availability' };
  if (input.isOutOfService) {
    return {
      label: input.outOfServiceReturnLabel
        ? `Out of service · back ${input.outOfServiceReturnLabel}`
        : 'Out of service',
      tone: 'warning',
      source: 'availability',
    };
  }
  if (input.isBlocked) {
    return {
      label: input.blockedReasonLabel ? `Blocked · ${input.blockedReasonLabel}` : 'Blocked',
      tone: 'muted',
      source: 'availability',
    };
  }
  if (input.ops) return { label: input.ops.label, tone: input.ops.tone, source: 'ops' };
  if (input.hasActiveBooking) return { label: 'On rental', tone: 'primary', source: 'booking' };
  if (input.hasNextBooking) return { label: 'Booked', tone: 'primary', source: 'booking' };
  return { label: 'Available', tone: 'success', source: 'booking' };
}

/** Chip classes per tone: tokens only. */
export const FLEET_STATUS_TONE: Record<FleetStatusTone, { dot: string; text: string; chip: string }> = {
  success: { dot: 'bg-success', text: 'text-success-text', chip: 'border-success/40 bg-success/10 text-success-text' },
  warning: { dot: 'bg-warning', text: 'text-warning-text', chip: 'border-warning/40 bg-warning/10 text-warning-text' },
  destructive: {
    dot: 'bg-destructive',
    text: 'text-destructive-text',
    chip: 'border-destructive/40 bg-destructive/10 text-destructive-text',
  },
  primary: { dot: 'bg-primary', text: 'text-primary-text', chip: 'border-primary/40 bg-primary/10 text-primary-text' },
  muted: { dot: 'bg-muted-foreground', text: 'text-muted-foreground', chip: 'border-border bg-muted text-muted-foreground' },
};

export interface ListingStateInput {
  /** The team's booking site is live. */
  marketplaceLive: boolean;
  marketplace_visible?: boolean | null;
  marketplace_unlisted?: boolean | null;
}

/**
 * The booking-site note for a card, or null when there is nothing unusual to say: the site is not
 * live, or the car is on it like the rest.
 */
export function listingException(input: ListingStateInput): 'Hidden from site' | 'Link only' | null {
  if (!input.marketplaceLive) return null;
  if (input.marketplace_unlisted === true) return 'Link only';
  if (input.marketplace_visible === false) return 'Hidden from site';
  return null;
}

/**
 * The second line under a car's name ("2023 Porsche 911 Turbo S"), or null when the name already
 * says it. Names are often exactly the year, make and model, and two identical lines help nobody.
 * When the name is the line minus the year ("BMW M8 Competition"), only the missing part is kept.
 */
export function vehicleSubtitle(
  name: string | null | undefined,
  parts: { year?: number | string | null; make?: string | null; model?: string | null },
): string | null {
  const subtitle = [parts.year, parts.make, parts.model]
    .filter((p) => p !== null && p !== undefined && String(p).trim() !== '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!subtitle) return null;
  const cleanName = (name ?? '').replace(/\s+/g, ' ').trim();
  if (!cleanName) return subtitle;
  const n = cleanName.toLowerCase();
  const s = subtitle.toLowerCase();
  if (n.includes(s)) return null;
  // "2024 Mercedes-AMG GT" over "2024 Mercedes-Benz AMG GT": the name already says the year and the
  // model, and the make spelled another way is not worth a second (often truncated) line.
  const model = String(parts.model ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const year = String(parts.year ?? '').trim().toLowerCase();
  if (model && n.includes(model) && (!year || n.includes(year))) return null;
  // Only a name that ends the line is cut from it ("2023" under "Porsche 911 Turbo S"). A name in the
  // middle ("Audi S8" in "2017 Audi S8 Plus") would leave "2017 Plus", which reads as a trim name, so
  // the whole line is kept.
  const at = s.indexOf(n);
  if (at >= 0 && at + n.length === s.length) {
    return subtitle.slice(0, at).replace(/\s+/g, ' ').trim() || null;
  }
  return subtitle;
}

/** Ops statuses that put the car in a renter's hands. */
const HANDOVER_OPS_STATUSES: readonly string[] = ['check_out_ready', 'renter_has'];

export interface OpsChoiceAvailability {
  isRetired: boolean;
  /** An open out-of-service work order, or the car's status is maintenance. */
  isOutOfService: boolean;
}

/**
 * Which of a car's next ops statuses it may be moved to now. A retired car takes none; a car in the
 * shop can still be inspected, washed and fuelled, but is never marked ready for pickup or handed to
 * a renter. (A manual date block is not included: a car blocked for another platform's rental does
 * go out to a renter.)
 */
export function opsStatusChoices<T extends string>(candidates: readonly T[], availability: OpsChoiceAvailability): T[] {
  if (availability.isRetired) return [];
  if (!availability.isOutOfService) return [...candidates];
  return candidates.filter((status) => !HANDOVER_OPS_STATUSES.includes(status));
}

export interface TaskSummaryInput {
  vehicle_id: string;
  status: string;
  priority: string;
  due_at: string | null;
}

export interface VehicleTaskSummary {
  count: number;
  /** One of the open tasks is overdue or urgent: the only case the count is shown in red. */
  needsAttention: boolean;
}

/** Open tasks per car, and whether any of them is overdue or urgent. */
export function vehicleTaskSummary(tasks: readonly TaskSummaryInput[], now: Date = new Date()): Record<string, VehicleTaskSummary> {
  const out: Record<string, VehicleTaskSummary> = {};
  const nowMs = now.getTime();
  for (const t of tasks) {
    if (t.status === 'completed' || t.status === 'cancelled') continue;
    const entry = (out[t.vehicle_id] ??= { count: 0, needsAttention: false });
    entry.count += 1;
    const overdue = !!t.due_at && new Date(t.due_at).getTime() < nowMs;
    if (overdue || t.priority === 'urgent') entry.needsAttention = true;
  }
  return out;
}
