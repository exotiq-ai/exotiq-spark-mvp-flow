import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Margin's figures could not be read. Shown in place of the figures, so a failed load never looks like an
 * empty period. The message comes from describeError().
 *
 * Its rule is the full edge where it sits straight on the grey page (a tab body); `surface="card"` keeps the
 * softer second-level rule inside a white card or sheet.
 */
export function MarginLoadError({
  title = "Margin could not load",
  message,
  onRetry,
  surface = "page",
}: {
  title?: string;
  message: string;
  onRetry: () => void;
  surface?: "page" | "card";
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-start",
        surface === "card" ? "border-border/60" : "border-border",
      )}
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive-text" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium">{title}</p>
        <p className="text-muted-foreground">{message}</p>
      </div>
      <Button variant="outline" className="min-h-10 shrink-0 lg:min-h-9" onClick={onRetry}>
        <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
        Try again
      </Button>
    </div>
  );
}
