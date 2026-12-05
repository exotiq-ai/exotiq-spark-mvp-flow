import { cn } from "@/lib/utils";

/**
 * One look for every tab in the phone bottom bar (the tabs in Dashboard.tsx and the "More" tab).
 * The current tab is Gulf Blue words under a small orange marker; it used to be a filled blue block.
 */
export function phoneTabClass(isActive: boolean): string {
  return cn(
    "relative flex flex-col items-center justify-center py-2 px-1 rounded-xl transition-colors min-h-[56px] min-w-[44px]",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    isActive ? "text-primary-text" : "text-muted-foreground active:bg-muted",
  );
}

/** The marker above the current tab's icon: the same 2 px orange line as the module tab underline. */
export const PHONE_TAB_MARKER_CLASS =
  "pointer-events-none absolute top-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-accent";
