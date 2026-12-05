import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A list on Bookings → Overview that opens and closes ("Upcoming bookings", "Completed bookings"). Its
 * title is a `.section-title` h2, like "Today's schedule" above it, so the three titles on the card share
 * one size and one typeface. The summary beside the title is body text.
 */
interface CollapsibleListSectionProps {
  title: string;
  /** "3 · $2,400 booked", or nothing when there is nothing to count. */
  summary?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}

export function CollapsibleListSection({ title, summary, defaultOpen = true, children }: CollapsibleListSectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();

  return (
    <section>
      <h2 className="section-title">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center justify-between gap-3 bg-card p-4 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        >
          <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
            <span>{title}</span>
            {summary && <span className="font-sans text-xs font-normal text-muted-foreground tabular-nums">{summary}</span>}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")}
          />
        </button>
      </h2>
      {open && (
        <div id={bodyId} className="bg-card p-4 pt-0">
          {children}
        </div>
      )}
    </section>
  );
}

export default CollapsibleListSection;
