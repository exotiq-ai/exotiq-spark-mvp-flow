import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * "How is this calculated?" beside a figure. A popover, not a tooltip: a tooltip opens on hover and keyboard
 * focus only, so on a phone or tablet the formula behind the page's main number could not be reached. The
 * trigger is a 40 px target; the negative margin keeps it from pushing its line apart.
 */
export function InfoPopover({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className="-my-3 -mx-2 inline-grid h-10 w-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" className="w-auto max-w-[280px] p-3 text-xs font-normal leading-relaxed">
        {children}
      </PopoverContent>
    </Popover>
  );
}
