/**
 * Home's working sections sit on cards (owner, 2026-12-03: the flat Home read as dull, with no depth). One
 * class for every card on the page so they share an edge and a corner: white with a visible edge on the grey
 * page in the light theme, a lighter tone than the page in the dark theme. One elevation device, no shadow.
 * Only sections that hold a list or a chart get a card; the figures row stays on the page.
 */
export const HOME_CARD = "rounded-xl border bg-card";

/** A Home card that opens something: the edge darkens on hover, the focus ring sits outside the card. */
export const HOME_CARD_BUTTON =
  "transition-colors hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-page";
