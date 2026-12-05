import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The one page header for a module: the sidebar name as the visible h1, an optional one-line description,
 * and optional controls beside it. Pulse, MotorIQ, FleetCopilot, Vault and Margin all open with it, so the
 * title sits at the same size and position in every module.
 */
interface ModuleHeaderProps {
  /** The module's sidebar name: "Pulse", "MotorIQ", "FleetCopilot™", "Vault", "Margin". */
  title: string;
  /** One plain sentence. Hidden on phones, where the tab bar follows straight away. */
  description?: string;
  /** Controls that belong to the whole module (a period filter, a status line). */
  children?: ReactNode;
  /**
   * Put the controls on a row of their own under the title at every width. Without it they sit beside the
   * title when there is room and wrap below when there is not, so a page whose controls change width (Margin's
   * filter bar on some tabs, a one-line note on others) would change the header's height as tabs change.
   */
  controlsBelow?: boolean;
  className?: string;
}

export const MODULE_TITLE_CLASS = "text-xl md:text-2xl font-semibold tracking-tight text-foreground";

export function ModuleHeader({ title, description, children, controlsBelow = false, className }: ModuleHeaderProps) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3", className)}>
      <div className="min-w-0 space-y-1">
        <h1 className={MODULE_TITLE_CLASS}>{title}</h1>
        {description && <p className="hidden text-sm text-muted-foreground md:block">{description}</p>}
      </div>
      {children && <div className={cn("min-w-0 max-w-full", controlsBelow && "basis-full")}>{children}</div>}
    </header>
  );
}

export default ModuleHeader;
