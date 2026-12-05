// MotorIQ → Dynamic Pricing: which view opens first and how many cars are listed
// (tested in src/test/councilBMotorIQ.test.ts and src/test/council3BMotorIQ.test.ts).

export type PricingFilter = 'all' | 'changes' | 'quotes' | 'holds';

export const PRICING_PAGE_SIZE = 10;

/**
 * The view to open on: suggested rate changes if there are any, else event quotes, else every car.
 * Opening on "All cars" with no changes meant a page of 52 cars that all said "keep".
 */
export function defaultPricingFilter(counts: { changes: number; quotes: number }): PricingFilter {
  if (counts.changes > 0) return 'changes';
  if (counts.quotes > 0) return 'quotes';
  return 'all';
}

const PRICING_FILTER_LABELS: Record<PricingFilter, string> = {
  all: 'All cars',
  changes: 'Rate changes',
  quotes: 'Event quotes',
  holds: 'Keep as is',
};

/**
 * The filters worth offering on Dynamic pricing: "All cars", then each other view only when it has a car in
 * it and does not list exactly the same cars as "All cars". "Rate changes 0" opened an empty view and
 * "Keep as is 52" beside "All cars 52" was the same list (round 5, opus-B R5-4).
 */
export function pricingFilterOptions(
  counts: Record<PricingFilter, number>,
  current?: PricingFilter,
): { value: PricingFilter; label: string; count: number }[] {
  const order: PricingFilter[] = ['all', 'changes', 'quotes', 'holds'];
  return order
    .filter((f) => f === 'all' || f === current || (counts[f] > 0 && !(f === 'holds' && counts.holds === counts.all)))
    .map((f) => ({ value: f, label: PRICING_FILTER_LABELS[f], count: counts[f] }));
}

/** The first page of rows, or all of them once the operator asks. */
export function pricingRowsShown<T>(rows: readonly T[], showAll: boolean): T[] {
  return showAll ? [...rows] : rows.slice(0, PRICING_PAGE_SIZE);
}

/**
 * Overview → "Booked ahead, next 30 days". The engine reports `null` when no day is booked in a period
 * (it never invents a figure), which for money already booked means exactly $0, not "n/a". The hint
 * compares with the last 30 days in the same words, instead of describing another period on its own.
 */
export function bookedAheadCell(
  amounts: { next: number | null | undefined; last: number | null | undefined },
  money: (n: number) => string,
): { value: string; hint: string } {
  return {
    value: money(amounts.next ?? 0),
    hint: amounts.last == null ? 'nothing earned in the last 30 days' : `vs ${money(amounts.last)} earned in the last 30 days`,
  };
}

interface QuoteLike {
  names: readonly string[];
  from: string;
  to: string;
  premiumPct: number;
}

export interface EventQuoteGroup<T, Q extends QuoteLike> {
  key: string;
  /** Up to two event names, as the quote strips used to print them. */
  eventName: string;
  from: string;
  to: string;
  /** "+18%" when every car has the same premium, otherwise the range "+15% to +22%". */
  premiumLabel: string;
  items: Array<{ row: T; quote: Q }>;
}

/**
 * Dynamic Pricing → Event quotes: one header per event and date range with its cars underneath, instead
 * of the same "Dec 2 to 8 +18%" strip repeated on fifty car cards. A car quoted for two events is listed
 * under each. Groups run in date order; cars keep the order they came in.
 */
export function groupEventQuotes<T, Q extends QuoteLike>(
  rows: readonly T[],
  quotesOf: (row: T) => readonly Q[],
): EventQuoteGroup<T, Q>[] {
  const groups = new Map<string, EventQuoteGroup<T, Q>>();
  for (const row of rows) {
    for (const quote of quotesOf(row)) {
      const eventName = quote.names.slice(0, 2).join(', ') || 'Event';
      const key = `${eventName}|${quote.from}|${quote.to}`;
      const group = groups.get(key) ?? { key, eventName, from: quote.from, to: quote.to, premiumLabel: '', items: [] };
      group.items.push({ row, quote });
      groups.set(key, group);
    }
  }
  const sign = (pct: number) => `${pct >= 0 ? '+' : ''}${pct}%`;
  return [...groups.values()]
    .map((group) => {
      const premiums = group.items.map((i) => i.quote.premiumPct);
      const low = Math.min(...premiums);
      const high = Math.max(...premiums);
      // The house range form, as in "+35–40%": one sign, an en dash, one percent sign.
      const label = low === high ? sign(low) : low >= 0 ? `+${low}–${high}%` : `${sign(low)} to ${sign(high)}`;
      return { ...group, premiumLabel: label };
    })
    .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.eventName.localeCompare(b.eventName));
}

/**
 * MotorIQ's tabs, in order. "Rate Tiers" (a tab that only said the tiers had moved) was removed by the
 * owner in round 4: rate tiers live in Fleet → Pricing, linked from the Dynamic pricing header. An old
 * `?tab=rate-tiers` link names no tab here, so the shared tab bar opens the first one (Overview).
 */
export const MOTORIQ_TAB_IDS = ['overview', 'calendar', 'pricing', 'forecast'] as const;
export type MotorIQTabId = (typeof MOTORIQ_TAB_IDS)[number];
