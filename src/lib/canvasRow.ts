/**
 * The one hover recipe for a full-width row button in a list that sits straight on the grey canvas (Pulse,
 * FleetCopilot's System alerts, MotorIQ "Your cars", Photos). The fill reaches 8 px past the row's content
 * on each side, so a label or an icon never sits on its edge, and its corners are rounded; the list's
 * hairlines stay where they are. The page's own padding (16 px on a phone) holds the 8 px overhang.
 *
 * A <button> keeps its fit-content width even when it is a block or a flex box, so the width is set: the
 * row's width plus the two overhangs. A row button that shares its line with another control (Pulse's
 * "Next 4 hours" call button) is a flex item instead and takes `-ml-2 pl-2` from this recipe.
 */
export const CANVAS_ROW_HOVER = "-mx-2 w-[calc(100%+1rem)] rounded-md px-2 transition-colors hover:bg-muted";
