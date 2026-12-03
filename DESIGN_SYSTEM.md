# exotiq design system

The operator app is a working tool: restraint and precision, not decoration. Tokens live in
`src/index.css` (values) and `tailwind.config.ts` (class names). Use the tokens; do not write literal
palette classes (`blue-600`, `purple-500`, `amber-400` …) for brand or state.

## Colour

### The palette

| Token | Light | Dark | Use for |
| --- | --- | --- | --- |
| `primary` (Gulf Blue `#0B3D91`) | `218 86% 31%` | `216 85% 52%` | Primary buttons, links, active navigation, selected states, focus rings, the current-period data series |
| `primary-text` | `218 86% 31%` | `216 90% 70%` | Gulf Blue carrying small words (`text-primary-text`): links, the active nav item |
| `accent` (Performance Orange `#FF6B35`) | `16 100% 60%` | `16 100% 60%` | The three jobs below, nothing else |
| `accent-text` | `16 100% 36%` | `16 100% 68%` | Orange carrying words or standing alone as an icon (`text-accent-text`) |
| `page` | `220 16% 97%` | `220 15% 8%` (= `background`) | The operator app's canvas (`bg-page`): the shell and the module tab bar. Nothing else |
| `background` / `card` | `0 0% 100%` | `220 15% 8%` / `220 15% 12%` | White surfaces on the canvas: cards, fields, dialogs, the sidebar, the header |
| `border` | `220 13% 86%` | `220 13% 25%` | Card edges and list dividers |
| `input` | `220 12% 80%` | `220 13% 25%` | Field outlines (a step darker, so a field reads as something to type in) |
| `muted` | `220 14% 93%` | `220 13% 18%` | Every neutral fill: hover / selected surfaces, skeletons, neutral pills, avatar discs, progress and segmented tracks |
| `success` / `warning` / `destructive` | green / amber / red | same | Status only. As words or numbers use `text-success-text`, `text-warning-text`, `text-destructive-text` |

Contrast, measured (WCAG): white on `primary` 9.99:1 light, 4.59:1 dark. `accent-foreground` (near-black) on
`accent` 6.33:1; white on `accent` is only 2.86:1, which is why the accent's foreground is dark.
`accent-text` 6.06:1 on white, 7.85:1 on the dark page. `primary-text` 7.39:1 on the dark page.
`muted` is 1.10:1 against the light page and 1.18:1 against a white card, so a neutral fill shows on both;
`muted-foreground` is 5:1 on the page, 5.4:1 on a card and 4.6:1 on `muted`.
`src/test/councilLookShellPalette.test.ts` checks these from the stylesheet.

In the dark theme one blue cannot carry white button text and also read as small link text on a dark
surface (the two limits cross at about 4.2:1). So `primary` is tuned for the button, and
`primary-text` is the lighter blue for words.

### Orange has three jobs

1. **Where you are:** the 2 px underline under the active tab in a module tab bar, and the small
   marker over the active tab in the phone bottom bar.
2. **Rari / AI:** the sparkle on "Ask Rari" and on AI insight markers. The surface stays neutral;
   only the sparkle is orange.
3. **One highlight in a chart:** at most one series or marker (`--chart-4`).

Never an orange button fill, never orange body text, never orange for a warning (amber is the
warning colour). Never a hover or selected surface: `bg-accent` on hover is a bug, use `bg-muted`.

### Charts

`--chart-1` is Gulf Blue, `--chart-2` and `--chart-5` are blue tints, `--chart-3` is a neutral grey,
`--chart-4` is the one orange highlight. A state inside a chart (paid, overdue) uses the status tokens.

### No longer in the palette

Purple / violet and the Rari teal are gone. The old token names (`gulf-blue`, `rari-teal`,
`rari-blue`, `performance-orange`, `bg-gradient-primary`) still resolve, to the colours above, so
older code keeps working; do not use them in new code. `rari-teal` and `rari-blue` are aliases of
`rari-accent` (orange) and `rari-surface` (a light neutral): the old names said the opposite of what
they hold. There are no gradient fills on text, no
glass / blur surfaces and no glow.

## Typography

### Scale
- **Page title (h1):** `text-xl md:text-2xl font-semibold` (20 px on a phone, 24 px from 768). Always
  through `<ModuleHeader>` (`src/components/dashboard/ModuleHeader.tsx`), whose title is the page's
  sidebar name. One h1 per page.
- **Section title (h2):** one size for the role in every module: the `.section-title` class
  (`src/index.css`), which is `text-base font-semibold` (16 px). The section heading above a list or
  table inside a module tab ("Outstanding payments", "Recent inspections", "Today's schedule",
  "Recent activity") is always this class, never a hand-picked `text-sm` or `text-lg`. It also sets the
  heading face, so a title drawn as a span (a collapsible list's button) matches its h2 siblings.
- **Summary figure:** `<KpiRail>` sets it (24 px, 28 px from `lg`). Do not hand-size figures.
- **Body:** `text-sm` (14 px) in the app, `text-base` for long prose.
- **Small:** `text-xs` (12 px) for labels, hints and metadata. Nothing in page content is under 12 px.

The classes `text-hero`, `text-h1`, `text-h2` and `text-h3` still exist for older and marketing
surfaces; operator screens use the scale above.

### Headings set their own tracking
The display face has a narrow space, so negative tracking below about 20 px runs words together
("Today'sschedule"). `src/index.css` handles this for every `h1`–`h6`, keyed to the size class and
not the tag:

- any heading: no negative tracking and `word-spacing: 0.08em`;
- a heading that is explicitly large (`text-2xl` and up, including `md:text-2xl` from its breakpoint):
  the tight display tracking;
- `tracking-tight` on a small heading has no effect.

So do not add `tracking-normal`, `tracking-tight` or a `[word-spacing:…]` patch to a heading. Keep
counts out of a heading's text (`Outstanding payments` + a count beside it, not inside the `h2`).

### Row titles
The title of a row in a flat list (a work order, a car, a customer) is not a heading: a `<p>` or `<span>`
with `.row-title` (body face, medium weight) and `text-sm`. Section titles above a list are `h2`; page
titles `h1`. Heading levels do not skip, and no heading sits inside a button.

### Words
Sentence case for headings, buttons, tab labels, column names and badges ("New booking",
"All locations"); capitals only for product names (Pulse, MotorIQ, FleetCopilot™, Vault, Margin, Rari).
The brand is "exotiq" or "Exotiq".

### Dates
- A date: `MMM d, yyyy` ("Nov 8, 2026"). With a time: `MMM d, yyyy · h:mm a`.
- A range: "Nov 8 – 15, 2026", "Nov 28 – Dec 5, 2026".
- Never the output of `toLocaleString()` with seconds, and never a date without its year where the
  year could be in doubt. Relative time ("16 days ago") is fine beside an exact date, not instead of
  one on a record.

## Navigation

- **Sidebar:** the page you are on is a Gulf Blue tint with Gulf Blue words
  (`bg-primary/10 text-primary-text`). No bar down the side, no solid block. Hover is `bg-muted`.
- **Module tab bars** (`src/components/common/ModuleTabs.tsx`, the only tab bar for a page): the
  active tab is the page's text colour over a 2 px orange underline
  (`data-[state=active]:border-accent`).
  - The open tab is in the address as `?tab=<id>`: read on arrival, written with `replace` on change,
    an unknown value falls back to the first tab (`src/lib/moduleTabParam.ts`). Do not keep a page's
    tab in component state only.
  - Below `lg` the tabs are equal columns. The short label (`shortLabel`) shows on a phone (below
    `md`); from 768 px the full label shows unless one of the bar's labels would be cut in its column,
    and then every tab with a short label uses it until `lg` (measured, never a mix of cut and whole
    words). From `lg` they are content-width and left-aligned, never stretched across the page.
  - `variant="scroll"` for long lists (Team Hub, Settings, Margin): one sideways-scrolling row, the
    active tab brought into view (left where it is when already whole, otherwise to the start so the
    tabs after it show whole). On touch widths (below `lg`) it is the plain native pattern: scroll-snap
    to tab starts, a partly visible next tab and a 20 px fade at an edge that has more; no arrow button
    and no solid cover. From `lg` an edge that has more gets a chevron button on a solid ground (at
    least 44 px, grown over a tab whose label it would cut) with a 4 px fade.
- **Phone bottom bar** (`src/components/mobile/phoneTabStyle.ts`): the active tab is Gulf Blue words
  under a small orange marker. Targets stay at least 44 px.
- **Phone "+"**: starts a new booking, nothing else. It is not drawn on Home or on a page that already
  has its own primary action (Bookings, Fleet, Customers, FleetCopilot, Settings, Team Hub, Vault,
  Margin; `src/lib/phoneNav.ts`). It stays on Pulse and MotorIQ.
- **Tablet sidebar** (768–1023 px): a 72 px icon rail in the page flow; opened, it lies over the page
  with a scrim and never pushes the content (`src/lib/sidebarLayout.ts`). Opened, it is a dialog: Tab
  stays inside it, the page behind does not scroll, Escape or the scrim closes it. In the rail every
  group is drawn whole, with no height animation.
- **Home** has no AI summary sentence; its Jump-to tiles show on the phone only (from 768 px the
  sidebar lists the same places). Its three tiles are one column on a phone, two (Next 4 hours across
  the row beneath) from 640 px, three only from `lg`. Recent activity is a flat hairline list like the
  alert list, a run of the same event is one line, and icons are drawn only when the events differ.
- **Rail icons** are all different: with no labels in the 72 px rail, two items with one icon cannot
  be told apart.
- **Header:** solid background with a hairline underneath. The team's own logo sits on a small light plate
  in the dark theme only (`dark:bg-logo-plate`): most logos are dark artwork on a transparent ground.
- **Count badges:** red for unread alerts, amber for high priority, Gulf Blue otherwise.

## Buttons

One filled style: solid Gulf Blue, flat. One primary button per view; everything else is outline,
ghost or a text link.

```tsx
<Button variant="default">Save changes</Button>   {/* the one primary action */}
<Button variant="outline">Cancel</Button>
<Button variant="ghost">Learn more</Button>
<Button variant="destructive">Delete</Button>
```

`secondary` is a quiet neutral (muted) button. The names `premium`, `accent` and `glass` still exist
for older callers and render as the styles above; do not use them in new code.

## Touch sizing

A 768 px tablet is a touch device, so the compact pointer sizes start at `lg:`, never at `sm:` or `md:`.

- Controls are at least 40 px tall and wide below `lg`: `h-10 lg:h-8`, `min-h-10 lg:min-h-0`. Patterns
  like `h-10 sm:h-8`, `min-h-[40px] md:min-h-0` or `md:h-7` are bugs.
- A stand-alone text link that is an action gets a 40 px hit area on touch widths
  (`inline-flex min-h-10 items-center`).
- A link inside a sentence gets the `.link-hit` utility (`src/index.css`): an invisible 40 px box
  centred on the link takes the touches below `lg`, and the line keeps its normal height. Never put
  `min-h-10` on a link inside a paragraph.
- The shared `Switch` is 24 px tall but takes touches across 40 px below `lg` (an invisible box above
  and below); its off track is the `switch-off` token, a mid-grey at least 3:1 on any surface, so off
  never reads as disabled. Never restyle a switch's track per screen.
- Icon-only buttons are 40 px (`size="icon"`) and always have an `aria-label`.
- Primary navigation targets (phone bar, More sheet rows) are at least 44 px.

## Badges

- **Over a photo**, a state badge needs an opaque ground: the 10 % tints vanish on a dark car photo.
  Use `variant="destructiveOnPhoto"` for the attention / overdue case (an opaque page-colour pill,
  `destructive-text` words, a 40 % red hairline) and `variant="neutral"` (already opaque `bg-muted`)
  for the quiet case. Never put `destructive`, `warning` or `success` straight on an image.
- A state uses `success`, `warning`, `destructive` or `neutral`, with a sentence-case label from a
  label map; never the stored key ("pending_review"). The four are one family: a 10 % tint of the state
  colour with its `-text` colour for the words. No state badge is a solid fill.
- `secondary` is a quiet muted pill with the page's text colour, for counts and tags. It is not a
  status colour, and it is never louder than a state badge.
- `default` (filled Gulf Blue) is rare: one per view at most.

## Empty states

`<EmptyState>` (`src/components/common/EmptyState.tsx`) is a flat block: a small icon, one line at
body size, one muted sentence and, when there is something to do, a button. It has no card of its
own, so it never becomes a box inside a box. A quiet day is the normal state for a small operator;
it must not be the loudest thing on the page.

## Surfaces and summaries

### The canvas (light theme)
The operator shell (`src/pages/Dashboard.tsx`) and the module tab bar are `bg-page`, a faint cool grey;
cards, fields, dialogs, the sidebar and the header stay white (`bg-card` / `bg-background`). While the
shell is mounted the root is painted `--page` too (`useOperatorCanvas`, `html.operator-canvas` in
`src/index.css`), so the scrollbar gutter and the overscroll area are never a white strip. In the dark
theme `--page` is the background and cards are a lighter tone.

- **One elevation device:** a card is an edge, no shadow. Every `<Card>` variant, `flat` included, draws
  the full `border`; shadows are only for what floats (menus, dialogs, popovers, the notification panel).
  A colour edge (`border-warning/40`) may replace the grey one, never a fraction of it.
- **Home's working sections are cards** (`HOME_CARD` in `src/lib/homeSurface.ts`): one class, so they
  share an edge and a corner. The figures row stays on the page.
- **Module lists are cards** (owner, 2026-12-03): one card per titled section that holds a working list
  (Pulse → Happening now, Vault, MotorIQ "Your cars", FleetCopilot → Insights), the same card as Home's
  (`SECTION_CARD` and its parts in `src/lib/homeSurface.ts`; Margin's `<Card>` lists follow the same form).
  - The section's title, its count and its actions (View all, Upload, search, filters, Export, a list's
    Retry) sit in the card's header row; actions take `ml-auto`.
  - The rows are hairline-divided lines inside the card (`divide-border/60`, the deliberate second level
    on white). A row runs edge to edge on the card, on the card's inset (`px-4 sm:px-5`), and hovers on
    the card's width (`SECTION_CARD_ROW_BUTTON`, as Home's needs-you rows); "more" / "Show all" is the
    card's last row under a hairline. Never a card per row, per insight or per document; never a card
    inside a card (loading placeholders inside a card are rows, not a skeleton card).
  - An empty section keeps its card and header, with one muted line (as Home's Next 4 hours).
  - Side-by-side cards stack on a phone, and each is as tall as its own rows (`items-start`), so an empty
    one is not stretched into a tall blank card. The 16 px page gutter stays; no extra padding around a
    card.
  - Stay on the page, with no card: the page title, the tab bar, the figures row (`KpiRail`), notes and
    banners about the page (Stripe's "did not answer" note with Retry, Vault's sign banner), and prose
    (MotorIQ's "What deserves your attention").
- **Rules on the canvas are full strength:** what still sits on the page (the `KpiRail`'s own rules, the
  rule under the figures row, and any remaining page-level list such as Photos) draws `divide-border` /
  `border-border`, never `/60`.
- **Muted on the page:** use the full `bg-muted` / `hover:bg-muted` for a row hover, a skeleton or a
  neutral fill that sits on the canvas. A fraction (`hover:bg-muted/60`) is one lightness step from the
  page and shows nothing there.
- **Row hover on the canvas:** one recipe, `CANVAS_ROW_HOVER` (`src/lib/canvasRow.ts`: `-mx-2 px-2 rounded-md
  hover:bg-muted`, full row width plus the overhang): the fill reaches 8 px past the row's text and icons on
  each side and the hairlines stay where they are. It is only for rows that sit ON the page; a list that
  moves into a card drops it for the card's edge-to-edge row.
- Anything painted to match the bar or the page behind it (an edge cue, a fade) uses `--page`, not
  `--background`.

### Rules
- One elevation device per surface: a hairline border **or** a shadow, not both. A `<Card>` is a
  hairline border with no shadow. Card radius 12–16 px; pills only for small chips.
- Lists are flat rows with hairline dividers inside one surface (a module's list: one card), not a card
  full of bordered cards.
- A module summary is `<KpiRail>` (`src/components/common/KpiRail.tsx`): tabular figures,
  sentence-case 12 px labels, hairline dividers, no boxes and no icon chips. Two columns on a phone
  (a last odd figure takes the full row), four figures stay 2 × 2 until `lg`. A name is not a figure:
  put it on its own line under the rail.
  - A figure that filters the list below is a filter cell: pass `pressed` (true for the one that is on).
    It carries `aria-pressed`, a dotted underline under its label at rest and a Gulf Blue underlined
    label when on. No tinted block: the cells have no inner padding, so a tint sat against the figure.
  - Money in a rail is `<KpiMoney amount={…} />`: the full figure in the team's currency, shortened
    ("$2.31M") only when it does not fit its cell. Never shorten by viewport, and never build money
    with a literal "$" (`useMoney()` / `formatCurrency()` elsewhere). Home's rail and digest use it too.
  - While loading, `SkeletonStatsRow` / `SkeletonModuleBody` (`src/components/ui/skeleton-specialized.tsx`)
    draw the same hairline shape; no stat-card skeletons.
- "a · b · c" detail lines use `<InlineList>` (`src/components/common/InlineList.tsx`) or `joinPresent()`
  for plain text: empty parts are dropped and no dot is left at a line's start or end.
- Headings are sentence case. No uppercase tracked "eyebrow" line above a heading; uppercase
  micro-labels only for column or field labels.
- Money and counts use `tabular-nums`.
- `<CardTitle>` is an `h3` by default; a card straight under the page's `h1` passes `as="h2"` so the
  outline does not skip a level.

## Cookie banner

"Reject all" and "Accept all" are the same variant and size (two equal outline buttons); "Customize"
is the quieter third. 40 px below `lg`. On a phone the two answers share the first row at equal width
and Customize sits beneath. The banner is a named region ("Cookie preferences").

## Settings

- Leaving a section with unsaved edits asks first, whichever way the section changes: the section
  list, the phone tab bar, or the address (`?tab=`, which a link inside a form changes). "Keep
  editing" puts the address back.
- The desktop section list follows a long section down the page so it stays in view; it is moved by
  `src/lib/followScroll.ts`, because CSS `sticky` cannot stick inside the page's `<main>`.

## Dos and don'ts

**Do**
- Use `primary` for the main action, links and selected states.
- Use `muted` for hover and neutral selection (the full `bg-muted` on the canvas, see "The canvas").
- Use the status colours only for a state, and their `-text` partners when the colour carries words.
- Colour a number only when its state is the message (overdue money, an expired document).
- Check both themes.

**Don't**
- Don't use orange outside its three jobs.
- Don't write literal palette classes for brand or state.
- Don't use `text-white` / `bg-white` directly (use `foreground` / `background` / `card`, or
  `logo-plate` for the one surface that is white in both themes).
- Don't add gradients on text, blur, glow, or a coloured bar down one side of a rounded box.
