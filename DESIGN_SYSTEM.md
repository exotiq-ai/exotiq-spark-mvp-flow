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
| `muted` | `220 14% 96%` | `220 13% 18%` | Every neutral hover / selected surface: menus, selects, toggles, list rows |
| `success` / `warning` / `destructive` | green / amber / red | same | Status only. As words or numbers use `text-success-text`, `text-warning-text`, `text-destructive-text` |

Contrast, measured (WCAG): white on `primary` 9.99:1 light, 4.59:1 dark. `accent-foreground` (near-black) on
`accent` 6.33:1; white on `accent` is only 2.86:1, which is why the accent's foreground is dark.
`accent-text` 6.06:1 on white, 7.85:1 on the dark page. `primary-text` 7.39:1 on the dark page.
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
older code keeps working; do not use them in new code. There are no gradient fills on text, no
glass / blur surfaces and no glow.

## Typography Hierarchy

### Scale
- **Hero:** `text-6xl` (60px) - Main dashboard metrics, hero numbers
- **H1:** `text-4xl` (36px) - Page titles, major headings
- **H2:** `text-2xl` (24px) - Section headers, card group titles
- **H3:** `text-xl` (20px) - Card titles, subsection headers
- **Body:** `text-base` (16px) - Default text (no class needed)
- **Small:** `text-sm` (14px) - Secondary information, labels
- **Tiny:** `text-xs` (12px) - Minimal text, micro-labels

### Usage Examples
```tsx
// Hero metric
<h2 className="text-hero">${revenue.month.toLocaleString()}</h2>

// Page title
<h1 className="text-h1">Dashboard</h1>

// Section header
<h2 className="text-h2">Revenue Trend</h2>

// Card title
<h3 className="text-h3">Active Bookings</h3>

// Small text
<p className="text-small text-muted-foreground">Last updated 5 min ago</p>
```

## Navigation

- **Sidebar:** the page you are on is a Gulf Blue tint with Gulf Blue words
  (`bg-primary/10 text-primary-text`). No bar down the side, no solid block. Hover is `bg-muted`.
- **Module tab bars** (`src/components/common/ModuleTabs.tsx`): the active tab is the page's text
  colour over a 2 px orange underline (`data-[state=active]:border-accent`).
- **Phone bottom bar** (`src/components/mobile/phoneTabStyle.ts`): the active tab is Gulf Blue words
  under a small orange marker. Targets stay at least 44 px.
- **Header:** solid background with a hairline underneath.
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

## Surfaces and summaries

- One elevation device per surface: a hairline border **or** a shadow, not both. A `<Card>` is a
  hairline border with no shadow. Card radius 12–16 px; pills only for small chips.
- Lists are flat rows with hairline dividers inside one surface, not a card full of bordered cards.
- A module summary is `<KpiRail>` (`src/components/common/KpiRail.tsx`): tabular figures,
  sentence-case 12 px labels, hairline dividers, no boxes and no icon chips.
- Headings are sentence case. No uppercase tracked "eyebrow" line above a heading; uppercase
  micro-labels only for column or field labels.
- Money and counts use `tabular-nums` (or the `.num` utility).

## Dos and don'ts

**Do**
- Use `primary` for the main action, links and selected states.
- Use `muted` for hover and neutral selection.
- Use the status colours only for a state, and their `-text` partners when the colour carries words.
- Colour a number only when its state is the message (overdue money, an expired document).
- Check both themes.

**Don't**
- Don't use orange outside its three jobs.
- Don't write literal palette classes for brand or state.
- Don't use `text-white` / `bg-white` directly (use `foreground` / `background` / `card`).
- Don't add gradients on text, blur, glow, or a coloured bar down one side of a rounded box.
