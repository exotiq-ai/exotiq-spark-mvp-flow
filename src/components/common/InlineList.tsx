import { Children, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * "a · b · c" lists (a plate, a status, a date …), one way everywhere.
 *
 * - Empty parts (null, false, "", undefined) are dropped, so a line never starts with "·" because the
 *   part before it was missing ("· ASTDB12").
 * - When the line wraps, no dot is left hanging at the end of a line or opening the next one: every
 *   part carries its dot in its own left padding, the row is shifted left by the dot's width and
 *   clipped, so the dot of the first part on each line falls outside the box. A part that wraps
 *   inside itself indents its second line by the same padding, so no letters are clipped.
 * - The dot is always set in the body face, never in a monospace part's width.
 */

/** The parts worth showing, in order: drops null, undefined, false, true and empty strings. */
export function presentParts(parts: readonly ReactNode[]): ReactNode[] {
  return parts.filter((part) => part !== null && part !== undefined && part !== false && part !== true && part !== "");
}

/** Plain-text form, for a title, an aria-label or a toast: "2024 · AST001 · Out of service". */
export function joinPresent(parts: readonly (string | number | null | undefined | false)[]): string {
  return parts
    .filter((part): part is string | number => part !== null && part !== undefined && part !== false && part !== "")
    .join(" · ");
}

interface InlineListProps {
  /** The parts, in order; empty ones are dropped. Children work too. */
  items?: readonly ReactNode[];
  children?: ReactNode;
  className?: string;
  /** Classes for each part (a part keeps its own element's classes as well). */
  itemClassName?: string;
}

export function InlineList({ items, children, className, itemClassName }: InlineListProps) {
  const source = items ?? Children.toArray(children);
  const parts = presentParts(source);
  if (parts.length === 0) return null;
  return (
    // The outer box clips; the inner row starts one dot-width to the left of it.
    <span className={cn("block overflow-hidden", className)} data-inline-list="">
      <span className="-ml-[1.25em] flex flex-wrap items-baseline">
        {parts.map((part, index) => (
          <span
            key={index}
            className={cn(
              // The dot lives in the part's own left padding (absolutely placed), not in the text flow:
              // when a long part wraps inside itself its second line starts after the padding, so only the
              // dot of the first part on a line is clipped, never the start of a continuation line.
              "relative min-w-0 pl-[1.25em] before:absolute before:left-0 before:top-0 before:w-[1.25em] before:text-center before:font-sans before:font-normal before:content-['·']",
              itemClassName,
            )}
          >
            {part}
          </span>
        ))}
      </span>
    </span>
  );
}

export default InlineList;
