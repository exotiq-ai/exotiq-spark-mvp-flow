import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The foot of a paged list: "Show 24 more" over "Showing 24 of 54". One pattern for Payments,
 * Customers, Fleet and Pricing (the slicing is src/lib/showMore.ts). Draws nothing once every row
 * is on screen.
 */
interface ShowMoreRowProps {
  /** How many the next press adds. */
  nextStep: number;
  shown: number;
  total: number;
  onShowMore: () => void;
  /** What is being listed, plural: "vehicles", "customers". Used in the button's accessible name. */
  noun?: string;
  className?: string;
}

export function ShowMoreRow({ nextStep, shown, total, onShowMore, noun, className }: ShowMoreRowProps) {
  if (nextStep <= 0) return null;
  return (
    <div className={cn("flex flex-col items-center gap-1 px-4 py-4", className)}>
      <Button
        type="button"
        variant="outline"
        className="h-10"
        onClick={onShowMore}
        aria-label={noun ? `Show ${nextStep} more ${noun}` : undefined}
      >
        Show {nextStep} more
      </Button>
      <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
        Showing {shown} of {total}
      </p>
    </div>
  );
}

export default ShowMoreRow;
