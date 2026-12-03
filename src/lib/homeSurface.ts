/**
 * Home's sections sit on cards (owner, 2026-12-03: the flat Home read as dull, with no depth). One class
 * for every surface on the page so they share an edge, a corner and a lift: white with a soft shadow on the
 * toned page in the light theme, a lighter tone than the page in the dark theme (`--shadow-card` is none).
 */
export const HOME_CARD = "rounded-xl border bg-card shadow-card";

/** A Home card that opens something: the edge darkens on hover, the focus ring sits outside the card. */
export const HOME_CARD_BUTTON =
  "transition-colors hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";
