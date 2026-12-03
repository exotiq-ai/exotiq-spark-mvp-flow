import { useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetFooter, SheetClose } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SlidersHorizontal } from "lucide-react";
import { MarginFilterBar, useMarginActiveFilterCount } from "./MarginFilterBar";
import { useMarginFilters } from "./MarginFiltersContext";
import { formatDayRange } from "@/lib/statusLabels";
import { useIsMobile } from "@/hooks/use-mobile";

export function MarginMobileFilterSheet() {
  const count = useMarginActiveFilterCount();
  const f = useMarginFilters();
  const [open, setOpen] = useState(false);
  // Used wherever the inline bar does not fit (phones up to a laptop with the sidebar open, fable-B R8-1):
  // from the bottom on a phone, from the side on anything wider.
  const isPhone = useIsMobile();

  // The period the figures cover is always in view, and the button says how many filters are in use, so a
  // chosen filter is never invisible. From a tablet up the two sit together instead of at opposite ends.
  return (
    <div className="flex items-center justify-between gap-2 md:justify-start md:gap-3">
      <div className="min-w-0 text-xs text-muted-foreground tabular-nums truncate">
        {formatDayRange(f.start, f.end)}
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="h-10 shrink-0 lg:h-9"
            aria-label={count > 0 ? `Filters, ${count} active` : "Filters"}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
            Filters
            {count > 0 && (
              <Badge variant="neutral" className="ml-2 h-5 px-1.5 text-xs tabular-nums">{count}</Badge>
            )}
          </Button>
        </SheetTrigger>
        <SheetContent
          side={isPhone ? "bottom" : "right"}
          className={isPhone ? "max-h-[85vh] overflow-y-auto" : "overflow-y-auto"}
        >
          <SheetHeader>
            <SheetTitle>Filter margin</SheetTitle>
          </SheetHeader>
          <div className="py-4">
            <MarginFilterBar vertical />
          </div>
          <SheetFooter>
            <SheetClose asChild>
              {/* Each choice applies as it is made, so the button only closes the sheet (round 9, opus-B R9-3). */}
              <Button className="w-full h-11">Done</Button>
            </SheetClose>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
