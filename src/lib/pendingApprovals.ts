/** Up to this many pending bookings, the "Pending approval" list opens expanded. */
export const PENDING_OPEN_LIMIT = 3;

/**
 * Whether the "Pending approval" list starts open. It is the one thing to act on in Bookings, and
 * Home links here when a booking needs confirming, so a short list is shown at once; a long one
 * starts as its count and stays out of the way of the rest of the page.
 */
export function pendingApprovalsStartOpen(count: number): boolean {
  return count > 0 && count <= PENDING_OPEN_LIMIT;
}
