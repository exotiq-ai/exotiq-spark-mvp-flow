/**
 * The booking-site summary above the cars on Fleet can be hidden (owner, 2026-12-03: the cars should be
 * the first thing on the page). Hiding records how many ready cars were waiting to be published at that
 * moment; the summary comes back only when more are waiting, since that is something to act on.
 */
export const LISTING_BANNER_HIDDEN_KEY = "exotiq.fleet.listingBannerHidden";

/** `hiddenAtPublishable`: ready-but-unpublished cars when it was hidden, or undefined if never hidden. */
export function listingBannerVisible(hiddenAtPublishable: number | undefined, publishable: number): boolean {
  if (hiddenAtPublishable === undefined) return true;
  return publishable > hiddenAtPublishable;
}
