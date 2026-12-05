/**
 * How FleetCopilot's System alerts show a stored notification: its priority and the tone of its icon.
 *
 * Both are keyed on the type the database triggers and edge functions write (the list is in
 * notificationRoute, src/lib/notificationPanel.ts), never on the bell's display tones ("warning", "error",
 * "success"), which no stored row carries: keyed on those, every alert drew the same icon and none was raised.
 * - payment_overdue, late_return: high (money owed past its date, a car not back)
 * - deposit_due, pending_pickup, maintenance_due: medium (something to do soon)
 * - damage, damage_claim: no raised priority, but a warning icon
 * - everything else: low, with a neutral information icon
 */

export type SystemAlertPriority = "high" | "medium" | "low";
export type SystemAlertTone = "destructive" | "warning" | "neutral";

const HIGH: readonly string[] = ["payment_overdue", "late_return"];
const MEDIUM: readonly string[] = ["deposit_due", "pending_pickup", "maintenance_due"];
const DAMAGE: readonly string[] = ["damage", "damage_claim"];

export function systemAlertPriority(type: string | null | undefined): SystemAlertPriority {
  const t = String(type ?? "");
  if (HIGH.includes(t)) return "high";
  if (MEDIUM.includes(t)) return "medium";
  return "low";
}

/** The icon's tone: red for a high alert, amber for a medium one or damage, neutral for the rest. */
export function systemAlertTone(type: string | null | undefined): SystemAlertTone {
  const priority = systemAlertPriority(type);
  if (priority === "high") return "destructive";
  if (priority === "medium" || DAMAGE.includes(String(type ?? ""))) return "warning";
  return "neutral";
}
