// Settings → Payments. The accepted payment methods are switches saved the moment they move, and the line under
// "Payment processing" says what is true for the account's state, not the same "Connect your Stripe account"
// once it is connected.

export type ConnectStatus = 'not_connected' | 'onboarding' | 'active' | 'restricted';

/** The list after flipping one method. Switching off the last one is refused: a team accepts something. */
export function toggledPaymentMethods(current: readonly string[], methodId: string): { next: string[]; refused: boolean } {
  if (current.includes(methodId)) {
    if (current.length <= 1) return { next: [...current], refused: true };
    return { next: current.filter((m) => m !== methodId), refused: false };
  }
  return { next: [...current, methodId], refused: false };
}

export function paymentProcessingDescription(status: ConnectStatus): string {
  switch (status) {
    case 'active':
      return 'Card payments, deposit holds and payouts run through your Stripe account.';
    case 'onboarding':
      return 'Finish your Stripe setup to accept card payments, place deposit holds and receive payouts.';
    case 'restricted':
      return 'Stripe has paused part of your account. The details are in your Stripe Dashboard.';
    default:
      return 'Connect your Stripe account to accept card payments, process holds, and receive payouts.';
  }
}
