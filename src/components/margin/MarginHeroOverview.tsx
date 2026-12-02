import { MarginOverview, type MarginSummaryProps } from "./MarginOverview";

/**
 * The phone summary of Margin. It used to be its own design (a hero card plus a swipe carousel of three cards
 * with different labels); it is now the same component as the desktop summary, which lays itself out for a
 * narrow screen: Operator net across the top, Margin and Gross booked two-up, then the six figures two per row.
 */
export function MarginHeroOverview(props: MarginSummaryProps) {
  return <MarginOverview {...props} />;
}
