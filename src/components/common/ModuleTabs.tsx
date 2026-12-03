import { ComponentType, ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useInRouterContext, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { resolveTab, scrollEdges, tabFromSearch, tabLabelIsCut, withTabParam, TAB_PARAM } from "@/lib/moduleTabParam";

/**
 * The one tab bar for a module page.
 *
 * - The open tab is kept in the address as `?tab=<id>` (read on arrival, written with `replace` when
 *   the tab changes, an unknown value falls back to the first tab), so a refresh, Back and a shared
 *   link land on the same tab. The rule lives in src/lib/moduleTabParam.ts.
 * - `variant="equal"` (default): equal columns; short labels on a phone (below `md`), and on a tablet
 *   (below `lg`) only when a full label does not fit its column ("Demand forecast" → "Forecast").
 *   `variant="scroll"`: one sideways-scrolling row for long lists (Team Hub, Settings, Margin), with a
 *   cue at each edge that has more, and the active tab brought into view.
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

  const measureEdges = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const next = scrollEdges(el);
    setEdges((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  }, []);

  // Keep "you are here" on screen: after a deep link, a refresh, or a jump from elsewhere on the page.
  // Only the row scrolls; the page never moves sideways.
  const centreActive = useCallback(
    (behavior: ScrollBehavior) => {
      const scroller = scrollerRef.current;
      const active = scroller?.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
      if (scroller && active && typeof scroller.scrollTo === "function") {
        const left =
          active.getBoundingClientRect().left - scroller.getBoundingClientRect().left + scroller.scrollLeft;
        scroller.scrollTo({ left: Math.max(0, left - (scroller.clientWidth - active.offsetWidth) / 2), behavior });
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
          "bg-background -mx-4 sm:-mx-6 lg:mx-0",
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
                className="overflow-x-auto overscroll-x-contain scrollbar-hide"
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
                          "shrink-0 gap-2 whitespace-nowrap min-h-[44px] px-3 md:px-4 py-2 text-sm",
                        )}
                      >
                        {Icon && <Icon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />}
                        {tab.label}
                      </TabsTrigger>
                    );
                  })}
                </TabsList>
              </div>

              {/* "More this way": a chevron on a solid 40 px ground with a 4 px fade past it, shown only
                  on an edge that has more. A longer fade left a half-faded piece of the tab beneath
                  beside the chevron, which read as a second arrow (round 5).
                  The chevrons are a pointer and touch convenience, so they are named but kept out of
                  the Tab order: keyboard users reach every tab through the tab list itself. */}
              {edges.start && (
                <div
                  data-testid="module-tabs-edge-start"
                  className="pointer-events-none absolute inset-y-0 left-0 bottom-px flex w-11 items-center justify-start bg-[linear-gradient(to_right,hsl(var(--background))_40px,transparent)]"
                >
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Show earlier tabs"
                    onClick={() => nudge(-1)}
                    className="pointer-events-auto flex h-full w-10 items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}
              {edges.end && (
                <div
                  data-testid="module-tabs-edge-end"
                  className="pointer-events-none absolute inset-y-0 right-0 bottom-px flex w-11 items-center justify-end bg-[linear-gradient(to_left,hsl(var(--background))_40px,transparent)]"
                >
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Show more tabs"
                    onClick={() => nudge(1)}
                    className="pointer-events-auto flex h-full w-10 items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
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

// Re-export TabsContent for convenience
export { TabsContent } from "@/components/ui/tabs";
