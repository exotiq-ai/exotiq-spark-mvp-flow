import { ComponentType, CSSProperties, ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useInRouterContext, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  edgeCovers,
  resolveTab,
  scrollEdges,
  tabFromSearch,
  tabLabelIsCut,
  tabScrollTarget,
  withTabParam,
  TAB_EDGE_CUE,
  TAB_PARAM,
} from "@/lib/moduleTabParam";

/**
 * The one tab bar for a module page.
 *
 * - The open tab is kept in the address as `?tab=<id>` (read on arrival, written with `replace` when
 *   the tab changes, an unknown value falls back to the first tab), so a refresh, Back and a shared
 *   link land on the same tab. The rule lives in src/lib/moduleTabParam.ts.
 * - `variant="equal"` (default): equal columns; short labels on a phone (below `md`), and on a tablet
 *   (below `lg`) only when a full label does not fit its column ("Demand forecast" → "Forecast").
 *   `variant="scroll"`: one sideways-scrolling row for long lists (Team Hub, Settings, Margin), with the
 *   active tab brought into view. On touch widths (below `lg`) it is the plain native pattern: the row
 *   snaps to tab starts, a partly visible next tab and a 20 px fade at an edge that has more are the
 *   cue, and nothing covers a tab. From `lg` an edge that has more gets an arrow button.
 *   From `lg` both are content-width and left-aligned, never stretched across the page.
 */

export interface ModuleTab {
  id: string;
  label: string;
  /**
   * Used by the equal-column variant on a phone (below `md`), where a column can be 70 px wide, and on a
   * tablet (below `lg`) when any full label would be cut in its column.
   */
  shortLabel?: string;
  icon?: ComponentType<{ className?: string }>;
}

interface ModuleTabsProps {
  tabs: ModuleTab[];
  defaultValue?: string;
  /** Controlled value. The address is still read and written unless `urlParam` is false. */
  value?: string;
  onValueChange?: (value: string) => void;
  children: ReactNode;
  className?: string;
  rightContent?: ReactNode;
  variant?: "equal" | "scroll";
  /** The address parameter that holds the open tab. `false` keeps the tab out of the address. */
  urlParam?: string | false;
  /** Older parameter names still honoured on read (Vault's `view`); removed on the next write. */
  urlAliases?: readonly string[];
  /** Names the tab list for assistive tech when the page has more than one. */
  ariaLabel?: string;
  id?: string;
  'data-tour'?: string;
}

export const ModuleTabs = (props: ModuleTabsProps) => {
  // Outside a router (a unit test, a storybook frame) the bar still works; it just has no address to keep.
  const inRouter = useInRouterContext();
  return inRouter && props.urlParam !== false ? <AddressModuleTabs {...props} /> : <LocalModuleTabs {...props} />;
};

const LocalModuleTabs = (props: ModuleTabsProps) => {
  const { tabs, defaultValue, value, onValueChange } = props;
  const [inner, setInner] = useState(() => resolveTab("", tabs.map((t) => t.id), defaultValue));
  const handleChange = (next: string) => {
    setInner(next);
    onValueChange?.(next);
  };
  return <ModuleTabsView {...props} current={value ?? inner} onChange={handleChange} />;
};

const AddressModuleTabs = (props: ModuleTabsProps) => {
  const { tabs, defaultValue, value, onValueChange, urlParam, urlAliases } = props;
  const [searchParams, setSearchParams] = useSearchParams();
  const options = { param: typeof urlParam === "string" ? urlParam : TAB_PARAM, aliases: urlAliases };
  const tabIds = tabs.map((t) => t.id);
  const addressTab = tabFromSearch(searchParams, tabIds, options);

  const [inner, setInner] = useState(() => addressTab ?? resolveTab("", tabIds, defaultValue));
  const current = value ?? inner;

  // Address → tab: on arrival, and whenever the address names another tab (a link inside the page,
  // Back / Forward, or a tab that only exists once a role or team has loaded).
  useEffect(() => {
    if (!addressTab || addressTab === current) return;
    setInner(addressTab);
    onValueChange?.(addressTab);
    // Only a change of the address should drive this, not every tab change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressTab]);

  // A controlled tab changed by the page itself ("Review rates" jumping to Pricing) is written to the
  // address too. Never on arrival: opening a module does not add ?tab= to a clean address.
  const lastValue = useRef(value);
  useEffect(() => {
    const changed = value !== undefined && value !== lastValue.current;
    lastValue.current = value;
    if (!changed || value === addressTab || !tabIds.includes(value)) return;
    setSearchParams((prev) => withTabParam(prev, value, options), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const handleChange = (next: string) => {
    setInner(next);
    onValueChange?.(next);
    setSearchParams((prev) => withTabParam(prev, next, options), { replace: true });
  };

  return <ModuleTabsView {...props} current={current} onChange={handleChange} />;
};

// The tab you are on: words in the page's text colour over a 2 px orange underline. This underline is
// the one place the module pages use orange; no tinted block and no shadow (the shared trigger adds
// both by default).
const TRIGGER_BASE = [
  "relative rounded-none border-b-2 border-transparent",
  "text-muted-foreground font-medium",
  "transition-colors duration-200 ease-out",
  "hover:text-foreground hover:bg-muted/50",
  "data-[state=active]:text-foreground data-[state=active]:font-semibold",
  "data-[state=active]:border-accent",
  "data-[state=active]:bg-transparent data-[state=active]:shadow-none",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:ring-offset-0",
].join(" ");

interface ModuleTabsViewProps extends ModuleTabsProps {
  current: string;
  onChange: (value: string) => void;
}

const ModuleTabsView = (props: ModuleTabsViewProps) => {
  const { tabs, current, onChange, children, className, rightContent, variant = "equal", ariaLabel, id } = props;
  // A tab that is no longer offered (a role or team changed) never leaves an empty page behind.
  const shown = tabs.some((t) => t.id === current) ? current : tabs[0]?.id ?? "";

  const scrollerRef = useRef<HTMLDivElement>(null);
  const hasCentredOnce = useRef(false);
  const [edges, setEdges] = useState({ start: false, end: false });
  // Width of each edge cue: the plain 44 px, grown to hide the whole of a tab that runs under it.
  const [covers, setCovers] = useState({ start: 0, end: 0 });

  const measureEdges = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const next = scrollEdges(el);
    setEdges((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
    const view = el.getBoundingClientRect();
    const tabEls = Array.from(el.querySelectorAll<HTMLElement>('[role="tab"]'));
    const rects = tabEls.map((t) => t.getBoundingClientRect());
    // Only a tab whose label (not just its side padding) runs under an arrow counts as cut.
    const inset = tabEls[0] ? parseFloat(getComputedStyle(tabEls[0]).paddingLeft) || 0 : 0;
    const cover = edgeCovers(rects, view.left, view.right, next, undefined, inset);
    setCovers((prev) => (prev.start === cover.start && prev.end === cover.end ? prev : cover));
  }, []);

  // Keep "you are here" on screen: after a deep link, a refresh, or a jump from elsewhere on the page.
  // A tab already whole in view stays where it is; otherwise it is brought to the row's snap position
  // at the start, so the tabs after it show whole (tabScrollTarget). Only the row scrolls; the page
  // never moves sideways.
  const centreActive = useCallback(
    (behavior: ScrollBehavior) => {
      const scroller = scrollerRef.current;
      const active = scroller?.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
      if (scroller && active && typeof scroller.scrollTo === "function") {
        const style = getComputedStyle(scroller);
        const left = tabScrollTarget({
          tabLeft: active.getBoundingClientRect().left - scroller.getBoundingClientRect().left + scroller.scrollLeft,
          tabWidth: active.offsetWidth,
          scrollLeft: scroller.scrollLeft,
          clientWidth: scroller.clientWidth,
          scrollWidth: scroller.scrollWidth,
          padStart: parseFloat(style.scrollPaddingLeft) || 0,
        });
        scroller.scrollTo({ left, behavior });
      }
      measureEdges();
    },
    [measureEdges],
  );

  useEffect(() => {
    if (variant !== "scroll") return;
    // Instant on arrival, animated on later changes.
    centreActive(hasCentredOnce.current ? "smooth" : "auto");
    hasCentredOnce.current = true;
  }, [variant, shown, tabs.length, centreActive]);

  // The row's width changes (the sidebar opens, the device turns): the active tab is brought back
  // into view, not only when the tab changes.
  useEffect(() => {
    if (variant !== "scroll") return;
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => centreActive("auto"));
    observer.observe(el);
    return () => observer.disconnect();
  }, [variant, centreActive]);

  // Equal columns on a tablet: when any full label is cut in its column, every tab that has a short
  // label shows it until `lg` (one rule for the whole bar, never a mix of cut and whole words). The
  // width at which it went short is remembered; when the bar grows past it, the full labels are tried
  // again.
  const listRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const compactWidth = useRef(0);
  const hasShortLabels = tabs.some((t) => t.shortLabel && t.shortLabel !== t.label);

  const measureLabels = useCallback(() => {
    const list = listRef.current;
    if (!list || !hasShortLabels) return;
    if (compact) {
      if (list.clientWidth > compactWidth.current) setCompact(false);
      return;
    }
    const full = Array.from(list.querySelectorAll<HTMLElement>("[data-tab-label='full']"));
    if (full.some((el) => tabLabelIsCut(el.scrollWidth, el.clientWidth))) {
      compactWidth.current = list.clientWidth;
      setCompact(true);
    }
  }, [compact, hasShortLabels]);

  useLayoutEffect(() => {
    if (variant !== "scroll") measureLabels();
  }, [variant, measureLabels, tabs]);

  useEffect(() => {
    const list = listRef.current;
    if (variant === "scroll" || !list || !hasShortLabels || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measureLabels());
    observer.observe(list);
    return () => observer.disconnect();
  }, [variant, hasShortLabels, measureLabels]);

  const nudge = (direction: 1 | -1) => {
    const el = scrollerRef.current;
    if (!el || typeof el.scrollBy !== "function") return;
    el.scrollBy({ left: direction * el.clientWidth * 0.6, behavior: "smooth" });
  };

  return (
    <Tabs id={id} value={shown} onValueChange={onChange} className={cn("w-full", className)}>
      {/* Tab header. Edge to edge on phones and tablets (it cancels the page gutter there); from
          1024 px, where the page gutter is wider, the rule lines up with the content instead of
          running 24 px past it on both sides. */}
      <div
        className={cn(
          "bg-page -mx-4 sm:-mx-6 lg:mx-0",
          variant === "scroll"
            ? // The hairline is an inset shadow here: the row is a scroll box, and a tab pulled 1 px
              // over a real border would be clipped by it.
              "shadow-[inset_0_-1px_0_0_hsl(var(--border))]"
            : "border-b border-border px-4 sm:px-6 lg:px-0",
        )}
        data-tour={props['data-tour']}
        data-variant={variant}
      >
        <div className="flex items-center justify-between">
          {variant === "scroll" ? (
            <div className="relative min-w-0 flex-1">
              <div
                ref={scrollerRef}
                onScroll={measureEdges}
                data-testid="module-tabs-scroller"
                className={cn(
                  "overflow-x-auto overscroll-x-contain scrollbar-hide",
                  // A flick comes to rest on a tab's start. On touch widths 40 px in, so the tail of the
                  // tab before it shows as the "more this way" cue; from lg clear of the 44 px arrow.
                  "snap-x snap-proximity scroll-pl-10 lg:scroll-px-11",
                )}
              >
                <TabsList
                  aria-label={ariaLabel}
                  className="inline-flex h-auto w-max items-stretch justify-start gap-0 rounded-none bg-transparent py-0 px-4 sm:px-6 lg:px-0"
                >
                  {tabs.map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <TabsTrigger
                        key={tab.id}
                        value={tab.id}
                        data-tab={tab.id}
                        className={cn(
                          TRIGGER_BASE,
                          "shrink-0 snap-start gap-2 whitespace-nowrap min-h-[44px] px-3 md:px-4 py-2 text-sm",
                        )}
                      >
                        {Icon && <Icon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />}
                        {tab.label}
                      </TabsTrigger>
                    );
                  })}
                </TabsList>
              </div>

              {/* "More this way" on touch widths (below lg): a 20 px fade from the page colour at an edge
                  that has more, over the partly visible next tab. No solid ground and no button, so
                  nothing covers a readable tab and a tap always lands on the tab under the finger. */}
              {edges.start && (
                <span
                  aria-hidden="true"
                  data-testid="module-tabs-fade-start"
                  className="pointer-events-none absolute left-0 top-0 bottom-px w-5 bg-gradient-to-r from-page to-transparent lg:hidden"
                />
              )}
              {edges.end && (
                <span
                  aria-hidden="true"
                  data-testid="module-tabs-fade-end"
                  className="pointer-events-none absolute right-0 top-0 bottom-px w-5 bg-gradient-to-l from-page to-transparent lg:hidden"
                />
              )}

              {/* From lg, where a pointer has no swipe: a chevron on a solid ground with a 4 px fade past
                  it, shown only on an edge that has more. The solid part is at least 44 px and grows to
                  cover the whole of a tab whose label runs under it (edgeCovers), so no cut word
                  (".ocations", "Billin") shows beside it. The whole cue is the button.
                  The chevrons are a pointer convenience, so they are named but kept out of the Tab
                  order: keyboard users reach every tab through the tab list itself. */}
              {edges.start && (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Show earlier tabs"
                  data-testid="module-tabs-edge-start"
                  onClick={() => nudge(-1)}
                  className="absolute left-0 top-0 bottom-px hidden items-center justify-start text-muted-foreground hover:text-foreground lg:flex"
                  style={edgeStyle(covers.start, "right")}
                >
                  <span className="flex h-full w-10 items-center justify-center">
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </span>
                </button>
              )}
              {edges.end && (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Show more tabs"
                  data-testid="module-tabs-edge-end"
                  onClick={() => nudge(1)}
                  className="absolute right-0 top-0 bottom-px hidden items-center justify-end text-muted-foreground hover:text-foreground lg:flex"
                  style={edgeStyle(covers.end, "left")}
                >
                  <span className="flex h-full w-10 items-center justify-center">
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </button>
              )}
            </div>
          ) : (
            // Equal columns that may shrink below their label (minmax(0, 1fr)); a plain 1fr cannot go
            // narrower than its content, so the last tab was pushed off the edge on a tablet.
            // From lg the list is a content-width row at the left: two tabs no longer stretch into two
            // half-page buttons with a half-page underline.
            <TabsList
              ref={listRef}
              aria-label={ariaLabel}
              data-compact={compact ? "" : undefined}
              className="flex-1 min-w-0 grid h-auto p-0 bg-transparent rounded-none gap-0 lg:flex lg:flex-none lg:justify-start"
              style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
            >
              {tabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <TabsTrigger
                    key={tab.id}
                    value={tab.id}
                    data-tab={tab.id}
                    className={cn(
                      TRIGGER_BASE,
                      // Vertical on mobile, horizontal on tablet+
                      "flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 lg:gap-2",
                      "min-w-0 min-h-[52px] sm:min-h-[44px] md:min-h-[48px] px-0.5 sm:px-2 lg:px-4 py-1.5 sm:py-2 md:py-2.5",
                      // -mb-px lets the 2 px underline sit on the bar's hairline instead of above it.
                      "-mb-px text-xs md:text-sm lg:flex-none",
                    )}
                  >
                    {Icon && <Icon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />}
                    {/* Short label on a phone; on a tablet only when a full label is cut (see
                        measureLabels). From lg the row is content-width, so the full label always fits. */}
                    <span className={cn("min-w-0 max-w-full truncate leading-tight", compact ? "lg:hidden" : "md:hidden")}>
                      {tab.shortLabel || tab.label}
                    </span>
                    <span
                      data-tab-label="full"
                      className={cn("hidden min-w-0 max-w-full truncate", compact ? "lg:inline" : "md:inline")}
                    >
                      {tab.label}
                    </span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          )}
          {rightContent && (
            <div className={cn("flex-shrink-0 pl-2", variant === "scroll" && "pr-4 sm:pr-6 lg:pr-0")}>
              {rightContent}
            </div>
          )}
        </div>
      </div>

      {/* Tab content with consistent spacing */}
      <div className="mt-4 sm:mt-6">
        {children}
      </div>
    </Tabs>
  );
};

/**
 * The lg edge cue: solid page colour across `width` px, then a 4 px fade toward the row. The bar is
 * `bg-page`, so the cue is --page: --background is white in the light theme and drew a white block over a tab.
 */
function edgeStyle(width: number, toward: "left" | "right"): CSSProperties {
  const solid = Math.max(width, TAB_EDGE_CUE);
  return {
    width: solid + 4,
    background: `linear-gradient(to ${toward}, hsl(var(--page)) ${solid}px, transparent)`,
  };
}

// Re-export TabsContent for convenience
export { TabsContent } from "@/components/ui/tabs";
