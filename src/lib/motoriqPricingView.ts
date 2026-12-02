// MotorIQ → Dynamic Pricing: which view opens first and how many cars are listed
// (tested in src/test/councilBMotorIQ.test.ts).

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

/** The first page of rows, or all of them once the operator asks. */
export function pricingRowsShown<T>(rows: readonly T[], showAll: boolean): T[] {
  return showAll ? [...rows] : rows.slice(0, PRICING_PAGE_SIZE);
}
