/**
 * One line of the dashboard's "Recent activity" list, in the operator's words.
 *
 * The activity log stores an event name ("marketplace_booking_created") and files every row under a
 * user. Requests that arrive from the booking site are filed under the team owner, so printing
 * "<owner> marketplace booking created" both shows a raw event name and credits the wrong person.
 */

export interface ActivityLike {
  activity_type: string;
  entity_type?: string | null;
  entity_id?: string | null;
  metadata?: Record<string, unknown> | null;
  user_name?: string | null;
}

export interface ActivityLine {
  /** Who did it, or null when nobody on the team did (a request from the booking site). */
  actor: string | null;
  /** What happened. Follows the actor's name when there is one, otherwise stands alone. */
  text: string;
  /** Booking reference, when the event carries one. */
  detail: string | null;
  /** Booking to open when the row is pressed, when the event is about a booking. */
  bookingId: string | null;
}

const TEAM_ACTIONS: Record<string, string> = {
  booking_created: 'created a booking',
  booking_updated: 'updated a booking',
  booking_cancelled: 'cancelled a booking',
  payment_recorded: 'recorded a payment',
  vehicle_added: 'added a vehicle',
  vehicle_updated: 'updated a vehicle',
  customer_added: 'added a customer',
  customer_updated: 'updated a customer',
  comment_added: 'left a comment',
  message_sent: 'sent a message',
  login: 'signed in',
  settings_updated: 'updated settings',
  marketplace_booking_approved: 'approved a booking request',
};

/** Events nobody on the team performed; the log files them under the team owner. */
const SYSTEM_EVENTS: Record<string, string> = {
  marketplace_booking_created: 'New booking request from your booking site',
};

export function describeActivity(activity: ActivityLike): ActivityLine {
  const ref = activity.metadata?.booking_ref;
  const detail = typeof ref === 'string' && ref.trim() ? ref.trim() : null;
  const bookingId =
    activity.entity_type === 'booking' && activity.entity_id ? activity.entity_id : null;

  const systemText = SYSTEM_EVENTS[activity.activity_type];
  if (systemText) return { actor: null, text: systemText, detail, bookingId };

  return {
    actor: activity.user_name?.trim() || 'A teammate',
    text: TEAM_ACTIONS[activity.activity_type] ?? activity.activity_type.replace(/_/g, ' '),
    detail,
    bookingId,
  };
}
