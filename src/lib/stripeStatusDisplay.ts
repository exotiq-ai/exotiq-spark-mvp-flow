// Settings → Payments: what a Stripe status badge may say.
// The page shows the status stored on the team at once and then checks it with Stripe. While that check was
// still running, or after it failed, the stored status was drawn as a green "Active" / "Enabled", so a failed
// check could read as a confirmed, healthy account. A status is only drawn as a state once Stripe confirmed
// it in this visit; until then it is the last one we recorded, in the neutral badge.

export type StripeConfirmState = 'pending' | 'confirmed' | 'failed';

export function stripeConfirmState(input: { confirmed: boolean; failed: boolean }): StripeConfirmState {
  if (input.failed) return 'failed';
  return input.confirmed ? 'confirmed' : 'pending';
}

export type StatusBadgeVariant = 'success' | 'warning' | 'neutral';

export interface StatusBadge {
  label: string;
  variant: StatusBadgeVariant;
}

/** The badge as recorded, or "Last recorded: …" in neutral until Stripe has confirmed it. */
export function stripeStatusBadge(recorded: StatusBadge, confirm: StripeConfirmState): StatusBadge {
  if (confirm === 'confirmed') return recorded;
  return { label: `Last recorded: ${recorded.label}`, variant: 'neutral' };
}
