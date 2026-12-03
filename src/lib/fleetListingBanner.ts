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

/** Cars that pass every check but are not on the booking site yet (what "Publish all ready" would publish). */
export function readyUnpublishedCount(vehicles: ReadonlyArray<{ ready: boolean; marketplace_visible: boolean }>): number {
  return vehicles.filter((v) => v.ready && !v.marketplace_visible).length;
}

/**
 * The stored number once the live count is known. When fewer ready cars are waiting than when the summary was
 * hidden (some were published elsewhere), the number drops to the live count, so the summary comes back as soon
 * as something new is waiting, not only once the old count is passed. It never rises while hidden.
 */
export function lowerListingBannerHiddenAt(hiddenAtPublishable: number | undefined, publishable: number): number | undefined {
  if (hiddenAtPublishable === undefined) return undefined;
  return publishable < hiddenAtPublishable ? publishable : hiddenAtPublishable;
}
