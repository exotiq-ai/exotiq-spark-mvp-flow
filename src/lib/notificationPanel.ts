/**
 * Words for the bell's panel.
 *
 * "Clear all" deletes every stored notification of the signed-in user from the database (all rows, not only the
 * up to 50 the panel has loaded), and only hides the AI insights, which are worked out from fleet data and come
 * back while they still apply. The confirm step says exactly that.
 */

/** The panel loads at most this many stored notifications (useNotifications). */
export const NOTIFICATIONS_LOADED_MAX = 50;

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export interface ClearAllCounts {
  /** Stored notifications loaded in the panel. */
  stored: number;
  /** How many of those are unread. */
  storedUnread: number;
  /** AI insights currently shown. */
  insights: number;
}

export function clearAllDescription({ stored, storedUnread, insights }: ClearAllCounts): string {
  const parts: string[] = [];
  if (stored > 0) {
    const capped = stored >= NOTIFICATIONS_LOADED_MAX;
    const n = capped ? `${stored} or more` : String(stored);
    const unread =
      storedUnread > 0 ? `, including ${capped ? "at least " : ""}${storedUnread} unread` : "";
    parts.push(
      `This deletes ${n} ${plural(stored, "notification", "notifications")}${unread}. This can't be undone.`,
    );
  }
  if (insights > 0) {
    parts.push(
      stored > 0
        ? "AI insights are only hidden and come back while they still apply."
        : `This hides ${insights} AI ${plural(insights, "insight", "insights")}. They come back while they still apply.`,
    );
  }
  return parts.join(" ");
}

/** Sentence-case label for an AI insight's level, never the raw key. */
export const AI_LEVEL_LABEL: Record<"critical" | "high" | "medium" | "info", string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  info: "Info",
};

/**
 * Where "View details" on a stored notification goes: the search params the dashboard reads (module plus the
 * module's own tab, view and record keys), or null when the notification has nowhere to land, in which case the
 * panel draws no "View details". Covers every type the app's database triggers and edge functions write:
 * - booking, booking_update, late_return, pending_pickup → the booking (Bookings, opened on it)
 * - payment, payment_overdue, deposit_due → Bookings → Payments, with the booking when there is one, in the keys
 *   Bookings reads for that (`tab=payments`, `paymentBookingId`), as useModuleNavigation's goToPayments sends them;
 *   a plain `bookingId` would open the booking's card on Overview instead
 * - damage, damage_claim → Vault → Claims, with the claim
 * - maintenance, maintenance_due → Fleet → Maintenance
 * - tenant_document_sent, tenant_document_signed → Vault, with the document to sign
 * - identity_manual_review, identity_verified, identity_requires_input → Vault → Verification, with the customer
 * - NOTIFICATION_TYPES_WITHOUT_ROUTE → null
 */
export type NotificationRoute = Record<string, string>;

/** Types that are written but have no screen to open from the panel. */
export const NOTIFICATION_TYPES_WITHOUT_ROUTE = [
  "mention",
  "role_change",
  "team_member_joined",
  "studio_hero_escalation",
] as const;

const idOf = (v: unknown): string | undefined =>
  typeof v === "string" && v !== "" ? v : typeof v === "number" ? String(v) : undefined;

export function notificationRoute(
  type: string | undefined,
  data: Record<string, unknown> | null | undefined,
): NotificationRoute | null {
  const d = data ?? {};
  const withId = (route: NotificationRoute, key: string, value: unknown): NotificationRoute => {
    const id = idOf(value);
    return id ? { ...route, [key]: id } : route;
  };
  switch (type) {
    case "booking":
    case "booking_update":
    case "late_return":
    case "pending_pickup":
      return withId({ module: "book" }, "bookingId", d.booking_id);
    case "payment":
    case "payment_overdue":
    case "deposit_due":
      return withId({ module: "book", tab: "payments" }, "paymentBookingId", d.booking_id);
    case "damage":
    case "damage_claim":
      return withId({ module: "vault", view: "claims" }, "damageClaimId", d.claim_id);
    case "maintenance":
    case "maintenance_due":
      return { module: "fleet", tab: "maintenance" };
    case "tenant_document_sent":
    case "tenant_document_signed":
      return withId({ module: "vault" }, "sign", d.tenant_document_id);
    case "identity_manual_review":
    case "identity_verified":
    case "identity_requires_input":
      return withId({ module: "vault", view: "verification" }, "customerId", d.customer_id);
    default:
      return null;
  }
}
