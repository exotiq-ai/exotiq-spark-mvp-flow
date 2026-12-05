import { SkeletonModuleBody } from "@/components/ui/skeleton-specialized";

/**
 * A tab's body while it loads, in the shape it will have: the shared `SkeletonModuleBody` (hairline summary
 * row over flat rows), without its tab-bar line, because inside a tab the page's own tab bar is already
 * drawn. `figures={0}` gives the list rows alone, for one section that is still loading while the rest of the
 * tab is shown.
 */
export function TabBodySkeleton({
  figures = 4,
  rows = 5,
  label = "Loading",
}: {
  figures?: number;
  rows?: number;
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-label={label}
      data-testid="tab-body-skeleton"
      // Hide the skeleton's tab-bar line (its first child) and the gap it would leave above the next part.
      className="[&>div>:first-child]:hidden [&>div>:nth-child(2)]:!mt-0"
    >
      <SkeletonModuleBody figures={figures} rows={rows} />
    </div>
  );
}
