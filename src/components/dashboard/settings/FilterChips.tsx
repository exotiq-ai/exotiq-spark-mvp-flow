import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface FilterChipOption<T extends string> {
  value: T;
  label: string;
  /** Shown after the label in tabular figures: "Active 2". */
  count?: number;
}

interface FilterChipsProps<T extends string> {
  /** Names the group for a screen reader: "Filter activity", "Show members". */
  label: string;
  options: ReadonlyArray<FilterChipOption<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/**
 * The one filter control for Team Hub and Settings lists (Activity, Directory, Marketplace vehicles): a row of
 * outlined chips, the chosen one in the primary tint. It is a set of toggle buttons (aria-pressed), never a
 * second filled button beside the page's one primary action, and it wraps on a phone so no option is hidden
 * behind a sideways scroll. 40 px tall on touch widths (below `lg`).
 */
export function FilterChips<T extends string>({ label, options, value, onChange, className }: FilterChipsProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap items-center gap-2", className)}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Button
            key={option.value}
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-h-[40px] gap-1.5 lg:min-h-0",
              on
                ? "border-primary/40 bg-primary/10 text-primary-text hover:bg-primary/10 hover:text-primary-text"
                : "text-muted-foreground",
            )}
          >
            {option.label}
            {/* The leading space keeps the spoken name "Active 2", not "Active2". */}
            {option.count !== undefined && <span className="tabular-nums"> {option.count}</span>}
          </Button>
        );
      })}
    </div>
  );
}
