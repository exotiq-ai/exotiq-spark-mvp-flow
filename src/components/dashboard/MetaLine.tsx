import type { ReactNode } from "react";

interface MetaLineProps {
  /** The facts in order; empty ones (null, false, "") are skipped. */
  parts: ReactNode[];
  className?: string;
}

/**
 * A line of facts joined by " · ". Each dot is kept with the fact that follows it (one no-wrap span), so a
 * wrapped line never ends on a hanging dot, and the dot is never set in a fact's own font (a monospace
 * reference made the dot after it twice as wide as the next one). Round 3, area B.
 */
export const MetaLine = ({ parts, className }: MetaLineProps) => {
  const shown = parts.filter((part) => part !== null && part !== undefined && part !== false && part !== "");
  return (
    <p className={className}>
      {/* Keyed spans, not keyed fragments: the dev-only component tagger adds attributes a fragment cannot take. */}
      {shown.map((part, i) =>
        i === 0 ? (
          <span key={i}>{part}</span>
        ) : (
          <span key={i}>
            {" "}
            <span className="whitespace-nowrap">· {part}</span>
          </span>
        ),
      )}
    </p>
  );
};
