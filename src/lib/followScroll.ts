/**
 * How far a side list (Settings' section list) moves down so it stays in view while a long column
 * beside it scrolls, without CSS `sticky`: the page's <main> sets `overflow-x: hidden`, which makes it
 * the sticky box, and it never scrolls itself, so a sticky child there never sticks.
 *
 * - `boxTop`: the top of the list's box (as tall as the row) relative to the viewport.
 * - `gap`: where the list should rest below the top of the viewport (under the sticky header).
 * - `boxHeight` / `listHeight`: the list never moves past the bottom of its row.
 */
export function followScrollOffset(boxTop: number, gap: number, boxHeight: number, listHeight: number): number {
  const room = Math.max(0, boxHeight - listHeight);
  return Math.round(Math.min(Math.max(gap - boxTop, 0), room));
}
