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

/**
 * A module's working list on a card (owner, 2026-12-03, after three reviewers agreed): Home's card, one per titled
 * section that holds a list (Pulse, Vault, MotorIQ "Your cars", FleetCopilot). Its title, count and actions sit in
 * the header row; its rows are hairline-divided lines inside it and run edge to edge, so a row's hover fills the
 * card's width (as Home's needs-you rows do) and the clip keeps the card's corners. Never a card per row, never a
 * card inside a card. An empty section keeps its card and header, with one muted line.
 */
export const SECTION_CARD = `${HOME_CARD} overflow-hidden`;

/**
 * The card's header row, on the rows' inset: the title with its count beside it; actions take `ml-auto` and sit on
 * the right. The spacing is Home's tile's (16 px over the title on a phone, 20 px from 640 px; 12 px under it).
 */
export const SECTION_CARD_HEADER = "flex flex-wrap items-baseline gap-x-2 gap-y-1 px-4 pb-3 pt-4 sm:px-5 sm:pt-5";

/** The rows: hairlines inside the white card (the soft second level), and one between the header and the first row. */
export const SECTION_CARD_LIST = "divide-y divide-border/60 border-t border-border/60";

/** A line in the card that is not a row (a note under the title, an empty message): the rows' inset. */
export const SECTION_CARD_INSET = "px-4 sm:px-5";

/** An empty section's one muted line, under its header. */
export const SECTION_CARD_EMPTY = "px-4 pb-4 text-sm text-muted-foreground sm:px-5 sm:pb-5";

/**
 * A row button in the card: the card's full width on the rows' inset, Home's row hover, and the focus ring drawn
 * inside (the card clips anything outside it). Add the row's own height and layout.
 */
export const SECTION_CARD_ROW_BUTTON =
  "w-full px-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5";

/** A "more" or "show all" button as the card's last row: full width under a hairline, square so the clip rounds it. */
export const SECTION_CARD_FOOTER_BUTTON =
  "w-full rounded-none border-t border-border/60 hover:bg-muted/40 focus-visible:ring-inset focus-visible:ring-offset-0";
