// Words for Team Hub: the Activity feed and the Audit Log both showed database keys
// ("marketplace_booking_created", "invitation_accepted_existing_user") where a label belongs.

import { describeActivity } from '@/lib/dashboardActivity';

/** "user_deactivated" → "User deactivated". The fallback for any key without a written label. */
export function humanizeKey(key: string): string {
  const words = key.replace(/_+/g, ' ').trim().toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : '';
}

// ───────────────────────── Team Activity ─────────────────────────

export interface ActivityTypeInfo {
  label: string;
  color: string;
  icon: string;
}

export const ACTIVITY_TYPES: Record<string, ActivityTypeInfo> = {
  login: { label: 'Logged in', color: 'text-success', icon: 'LogIn' },
  logout: { label: 'Logged out', color: 'text-muted-foreground', icon: 'LogOut' },
  booking_created: { label: 'Created booking', color: 'text-primary', icon: 'CalendarPlus' },
  booking_updated: { label: 'Updated booking', color: 'text-warning-tinted', icon: 'Calendar' },
  booking_cancelled: { label: 'Cancelled booking', color: 'text-destructive', icon: 'CalendarX' },
  // marketplace_booking_created is not here: nobody on the team does it (see activitySystemText).
  marketplace_booking_approved: { label: 'Approved marketplace booking', color: 'text-success', icon: 'Calendar' },
  marketplace_booking_cancelled: { label: 'Marketplace booking cancelled', color: 'text-destructive', icon: 'CalendarX' },
  marketplace_booking_refunded: { label: 'Refunded marketplace booking', color: 'text-warning-tinted', icon: 'DollarSign' },
  payment_recorded: { label: 'Recorded payment', color: 'text-success', icon: 'DollarSign' },
  vehicle_added: { label: 'Added vehicle', color: 'text-primary', icon: 'Car' },
  vehicle_updated: { label: 'Updated vehicle', color: 'text-warning-tinted', icon: 'Car' },
  customer_added: { label: 'Added customer', color: 'text-primary', icon: 'UserPlus' },
  customer_updated: { label: 'Updated customer', color: 'text-warning-tinted', icon: 'User' },
  role_changed: { label: 'Role changed', color: 'text-accent-text', icon: 'Shield' },
  settings_updated: { label: 'Updated settings', color: 'text-muted-foreground', icon: 'Settings' },
  settings_changed: { label: 'Updated settings', color: 'text-muted-foreground', icon: 'Settings' },
  message_sent: { label: 'Sent message', color: 'text-primary', icon: 'MessageSquare' },
  comment_added: { label: 'Added comment', color: 'text-primary', icon: 'MessageCircle' },
};

/**
 * The words for an event nobody on the team performed (a renter's request from the booking site), or null for
 * a teammate's action. The log files such events under the team owner's id; Team activity used to show them as
 * the owner's own, with the owner's photo. The words come from Home's Recent activity (describeActivity in
 * src/lib/dashboardActivity.ts), so the same event has one name in both places.
 */
export function activitySystemText(type: string): string | null {
  const line = describeActivity({ activity_type: type });
  return line.actor === null ? line.text : null;
}

export function activityLabel(type: string): string {
  return activitySystemText(type) ?? ACTIVITY_TYPES[type]?.label ?? humanizeKey(type);
}

export type ActivityCategory = 'logins' | 'bookings' | 'payments' | 'team' | 'other';

/** One rule for both the tab filters and the "today" counts (they used two different ones, and the
 *  Bookings tab left out every marketplace booking). */
export function activityCategory(type: string): ActivityCategory {
  if (type === 'login' || type === 'logout') return 'logins';
  if (/(^|_)booking_/.test(type)) return 'bookings';
  if (type.startsWith('payment_')) return 'payments';
  if (type === 'role_changed' || type === 'settings_updated' || type === 'settings_changed') return 'team';
  return 'other';
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

export interface ActivityDetailParts {
  /** "Booking BK-1042", or null when the event names no booking. Shown as a link when the row has a booking id. */
  booking: string | null;
  /** Everything else the record says: the car, the customer, the amount, the new role. */
  rest: string;
}

/** What the event was about, from its metadata, with the booking kept apart so it can be a link. */
export function activityDetailParts(
  metadata: Record<string, unknown> | null | undefined,
  formatMoney: (amount: number) => string,
): ActivityDetailParts {
  if (!metadata) return { booking: null, rest: '' };
  const bookingRef = text(metadata.booking_ref);
  const parts: string[] = [];
  const vehicle = text(metadata.vehicle_name);
  if (vehicle) parts.push(vehicle);
  const customer = text(metadata.customer_name);
  if (customer) parts.push(`for ${customer}`);
  const amount = Number(metadata.amount);
  if (metadata.amount !== undefined && metadata.amount !== null && metadata.amount !== '' && Number.isFinite(amount)) {
    parts.push(formatMoney(amount));
  }
  const newRole = text(metadata.new_role);
  if (newRole) parts.push(`now ${humanizeKey(newRole)}`);
  return { booking: bookingRef ? `Booking ${bookingRef}` : null, rest: parts.join(' · ') };
}

/** What the event was about, from its metadata: the booking, the vehicle, the customer, the amount. */
export function activityDetail(
  metadata: Record<string, unknown> | null | undefined,
  formatMoney: (amount: number) => string,
): string {
  const { booking, rest } = activityDetailParts(metadata, formatMoney);
  return [booking, rest].filter(Boolean).join(' · ');
}

/** The booking an activity row is about, so its reference can open that booking. Null when the row names none. */
export function activityBookingId(activity: {
  entity_type?: string | null;
  entity_id?: string | null;
  metadata?: Record<string, unknown> | null;
}): string | null {
  if (activity.entity_type === 'booking' && text(activity.entity_id)) return text(activity.entity_id);
  return text(activity.metadata?.booking_id) || null;
}

/**
 * Activity and the Audit Log load the newest `limit` rows and filter those in the browser. When the list is
 * full and a filter or search is on, "nothing found" only means "not among the newest ones": say so.
 * Null when the whole history is loaded, or nothing is narrowing it.
 */
export function latestWindowNote(input: {
  loaded: number;
  limit: number;
  narrowed: boolean;
  /** What the rows are called: "events", "entries". */
  noun: string;
}): string | null {
  if (!input.narrowed || input.loaded < input.limit) return null;
  return `Filters look at the latest ${input.limit} ${input.noun} only.`;
}

// ───────────────────────── Audit Log ─────────────────────────

export type AuditTone = 'info' | 'warning' | 'success' | 'destructive' | 'neutral';
export type AuditIcon = 'shield' | 'user-plus' | 'user-minus' | 'user-check' | 'mail';

export interface AuditActionInfo {
  label: string;
  tone: AuditTone;
  icon: AuditIcon;
  /** False when the label is the humanised fallback. */
  known: boolean;
}

const AUDIT_ACTIONS: Record<string, Omit<AuditActionInfo, 'known'>> = {
  role_change: { label: 'Role changed', tone: 'info', icon: 'shield' },
  bulk_role_change: { label: 'Role changed', tone: 'info', icon: 'shield' },
  super_admin_role_change: { label: 'Role changed', tone: 'info', icon: 'shield' },
  permissions_updated: { label: 'Permissions updated', tone: 'warning', icon: 'shield' },
  user_invited: { label: 'Invitation sent', tone: 'success', icon: 'mail' },
  invitation_resent: { label: 'Invitation resent', tone: 'success', icon: 'mail' },
  super_admin_invite_sent: { label: 'Invitation sent', tone: 'success', icon: 'mail' },
  invitation_accepted: { label: 'Joined the team', tone: 'success', icon: 'user-plus' },
  invitation_accepted_existing_user: { label: 'Joined the team', tone: 'success', icon: 'user-plus' },
  invitation_claimed_by_email: { label: 'Joined the team', tone: 'success', icon: 'user-plus' },
  user_deactivated: { label: 'Deactivated', tone: 'warning', icon: 'user-minus' },
  user_reactivated: { label: 'Reactivated', tone: 'success', icon: 'user-check' },
  user_deleted: { label: 'Removed', tone: 'destructive', icon: 'user-minus' },
};

export function auditActionInfo(action: string): AuditActionInfo {
  const known = AUDIT_ACTIONS[action];
  if (known) return { ...known, known: true };
  return { label: humanizeKey(action) || 'Change', tone: 'neutral', icon: 'shield', known: false };
}

// An invitation row is written against the inviter's own id (user_id = changed_by): the person invited
// exists only in metadata. Reading the user_id profile there made the log say the owner invited himself.
const INVITATION_ACTIONS = new Set(['user_invited', 'super_admin_invite_sent', 'invitation_resent']);

/**
 * Who the entry is about. For an invitation: the invitee from metadata, never the `user_id` profile (that is
 * the inviter). Otherwise the profile name when we have it, then what the writer left in metadata.
 */
export function auditAffectedName(input: {
  action?: string;
  profileName: string | null | undefined;
  metadata: Record<string, unknown> | null | undefined;
}): string | null {
  const m = input.metadata ?? {};
  if (input.action && INVITATION_ACTIONS.has(input.action)) {
    return text(m.invited_name) || text(m.invited_email) || text(m.email) || null;
  }
  return (
    text(input.profileName) ||
    text(m.deleted_user_name) ||
    text(m.deleted_user_email) ||
    text(m.invited_email) ||
    text(m.email) ||
    null
  );
}

export interface AuditSentence {
  before: string;
  /** Rendered with emphasis. */
  name: string;
  after: string;
}

const JOINED = new Set(['invitation_accepted', 'invitation_accepted_existing_user', 'invitation_claimed_by_email']);
const ROLE_CHANGES = new Set(['role_change', 'bulk_role_change', 'super_admin_role_change']);
const INVITES = new Set(['user_invited', 'super_admin_invite_sent']);

export function auditSentence(action: string, affectedName: string | null): AuditSentence {
  const name = affectedName || 'a team member';
  if (action === 'user_deactivated') return { before: 'Deactivated ', name, after: '' };
  if (action === 'user_reactivated') return { before: 'Reactivated ', name, after: '' };
  if (action === 'user_deleted') return { before: 'Removed ', name, after: '' };
  if (INVITES.has(action)) return { before: 'Invited ', name, after: '' };
  if (action === 'invitation_resent') return { before: 'Resent the invitation to ', name, after: '' };
  if (JOINED.has(action)) return { before: '', name, after: ' joined the team' };
  if (ROLE_CHANGES.has(action)) return { before: '', name, after: '’s role changed' };
  if (action === 'permissions_updated') return { before: '', name, after: '’s permissions updated' };
  return { before: `${auditActionInfo(action).label}: `, name, after: '' };
}

/**
 * The line under the sentence: who did it. The sentence already says what happened, so the verb is not repeated.
 * - A join is recorded with the inviter as `changed_by`: "invited by Sam", not "by Sam" (Sam did not do the joining).
 * - An invitation is about the invitee, so the actor is always worth naming.
 * - Anything a person did to their own record needs no byline.
 * Empty when nobody is on record.
 */
export function auditByline(input: {
  action: string;
  actorId: string | null | undefined;
  actorName: string | null | undefined;
  subjectId: string | null | undefined;
}): string {
  const actor = text(input.actorName);
  if (!actor) return '';
  if (JOINED.has(input.action)) return `invited by ${actor}`;
  if (INVITATION_ACTIONS.has(input.action)) return `by ${actor}`;
  if (input.actorId && input.subjectId && input.actorId === input.subjectId) return '';
  return `by ${actor}`;
}

/**
 * One join can be logged twice (two of the "joined" actions inside the same minute). Keep the first of each
 * such pair in the order given (the log is newest first) so a person joins once on screen.
 */
export function collapseDuplicateJoins<T extends { action: string; user_id: string | null; created_at: string }>(
  entries: readonly T[],
  windowMs = 60_000,
): T[] {
  const kept: T[] = [];
  const keptJoins = new Map<string, number[]>();
  for (const entry of entries) {
    if (JOINED.has(entry.action) && entry.user_id) {
      const at = new Date(entry.created_at).getTime();
      const seen = keptJoins.get(entry.user_id) ?? [];
      if (Number.isFinite(at) && seen.some((other) => Math.abs(other - at) <= windowMs)) continue;
      keptJoins.set(entry.user_id, [...seen, at]);
    }
    kept.push(entry);
  }
  return kept;
}

interface AuditFilter {
  value: string;
  label: string;
  actions: string[];
}

const AUDIT_FILTERS: AuditFilter[] = [
  { value: 'role_change', label: 'Role changes', actions: [...ROLE_CHANGES] },
  { value: 'permissions_updated', label: 'Permission updates', actions: ['permissions_updated'] },
  { value: 'user_invited', label: 'Invitations sent', actions: [...INVITES, 'invitation_resent'] },
  { value: 'invitation_accepted', label: 'Joined the team', actions: [...JOINED] },
  { value: 'user_deactivated', label: 'Deactivations', actions: ['user_deactivated'] },
  { value: 'user_reactivated', label: 'Reactivations', actions: ['user_reactivated'] },
  { value: 'user_deleted', label: 'Removals', actions: ['user_deleted'] },
];

/** The filter list: one entry per family, plus any action in the loaded entries that has no family. */
export function auditFilterOptions(actionsPresent: string[]): Array<{ value: string; label: string }> {
  const covered = new Set(AUDIT_FILTERS.flatMap((f) => f.actions));
  const extras = [...new Set(actionsPresent)]
    .filter((a) => a && !covered.has(a))
    .map((a) => ({ value: a, label: auditActionInfo(a).label }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return [...AUDIT_FILTERS.map(({ value, label }) => ({ value, label })), ...extras];
}

export function matchesAuditFilter(action: string, filter: string): boolean {
  if (filter === 'all') return true;
  const family = AUDIT_FILTERS.find((f) => f.value === filter);
  return family ? family.actions.includes(action) : action === filter;
}
