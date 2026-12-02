import { useState, useEffect, ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

interface CollapsibleSectionProps {
  id: string;
  title: string;
  icon?: ReactNode;
  badge?: string | number;
  badgeVariant?: "default" | "secondary" | "destructive" | "outline";
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  headerClassName?: string;
  actions?: ReactNode;
}

export const CollapsibleSection = ({
  id,
  title,
  icon,
  badge,
  badgeVariant = "secondary",
  children,
  defaultOpen = true,
  className,
  headerClassName,
  actions
}: CollapsibleSectionProps) => {
  const storageKey = `pulse-section-${id}`;
  
  const [isOpen, setIsOpen] = useState(() => {
    const stored = localStorage.getItem(storageKey);
    return stored !== null ? stored === "true" : defaultOpen;
  });

  useEffect(() => {
    localStorage.setItem(storageKey, String(isOpen));
  }, [isOpen, storageKey]);

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <Card variant="flat" className={cn("overflow-hidden", className)}>
        {/* The chevron button is the real control (named, keyboard-reachable, aria-expanded from Radix).
            Clicking anywhere on the header row is a mouse shortcut for the same toggle. */}
        <div
          className={cn(
            "flex items-center justify-between p-4 cursor-pointer hover:bg-muted/30 transition-colors",
            headerClassName
          )}
          onClick={() => setIsOpen((open) => !open)}
        >
          <div className="flex items-center gap-2">
            {icon}
            <h2 className="text-base font-semibold">{title}</h2>
            {badge !== undefined && (
              <Badge variant={badgeVariant} className="ml-1 tabular-nums">
                {badge}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            {actions && (
              <div onClick={(e) => e.stopPropagation()}>
                {actions}
              </div>
            )}
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-10 w-10 md:h-8 md:w-8"
                aria-label={`${isOpen ? "Collapse" : "Expand"} ${title}`}
                onClick={(e) => e.stopPropagation()}
              >
                {isOpen ? (
                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>
            </CollapsibleTrigger>
          </div>
        </div>
        <CollapsibleContent>
          <div className="px-4 pb-4">
            {children}
          </div>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
};
