// Customers list helpers: the last / next booking per customer, and simple paging.

export interface CustomerBookingLike {
  customer_id: string | null;
  start_date: string;
}

export interface CustomerBookingDates {
  /** Latest booking start that is not in the future, by customer id. */
  last: Record<string, string>;
  /** Earliest booking start that is still ahead, by customer id. */
  next: Record<string, string>;
}

export function splitCustomerBookingDates(
  bookings: CustomerBookingLike[],
  now: Date = new Date(),
): CustomerBookingDates {
  const last: Record<string, string> = {};
  const next: Record<string, string> = {};
  const nowMs = now.getTime();

  bookings.forEach((b) => {
    if (!b.customer_id) return;
    const t = new Date(b.start_date).getTime();
    if (Number.isNaN(t)) return;
    if (t <= nowMs) {
      const current = last[b.customer_id];
      if (!current || t > new Date(current).getTime()) last[b.customer_id] = b.start_date;
    } else {
      const current = next[b.customer_id];
      if (!current || t < new Date(current).getTime()) next[b.customer_id] = b.start_date;
    }
  });

  return { last, next };
}

export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/** One page of a list; a page index that no longer exists (after filtering) is clamped. */
export function pageSlice<T>(items: T[], page: number, pageSize: number): T[] {
  const safe = Math.min(Math.max(0, page), pageCount(items.length, pageSize) - 1);
  return items.slice(safe * pageSize, (safe + 1) * pageSize);
}

export type CustomerViewMode = 'list' | 'cards';

/**
 * Where the operator's own choice of customer view is kept. A new key: the old one was written on
 * every visit with the width-based default, so it never recorded a choice.
 */
export const CUSTOMER_VIEW_STORAGE_KEY = 'exotiq-customers-view';

/** The flat list is the default at every width; cards are the optional view, kept once chosen. */
export function initialCustomerView(stored: string | null | undefined): CustomerViewMode {
  return stored === 'cards' ? 'cards' : 'list';
}

/**
 * The "Last booking" figure. The dates come from the bookings on record, while lifetime value and the
 * booking count are the customer's stored totals (they include history imported without its bookings),
 * so the line says which case it is instead of "Never" beside a lifetime value:
 *  - a past booking on record: "3 days ago";
 *  - only a future one: "Next Dec 9, 2026";
 *  - none on record but stored history: "Not on record";
 *  - no history at all: "Never".
 */
export function lastBookingText(
  last: string | undefined,
  next: string | undefined,
  stored: { total_bookings?: number | null; lifetime_value?: number | null },
  formatRelative: (iso: string) => string,
  formatDay: (iso: string) => string,
): string {
  if (last) return formatRelative(last);
  if (next) return `Next ${formatDay(next)}`;
  if ((stored.total_bookings ?? 0) > 0 || (stored.lifetime_value ?? 0) > 0) return 'Not on record';
  return 'Never';
}
