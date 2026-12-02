import { ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ModuleTab {
  id: string;
  label: string;
  shortLabel?: string;
  icon: LucideIcon;
}

interface ModuleTabsProps {
  tabs: ModuleTab[];
  defaultValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  children: ReactNode;
  className?: string;
  rightContent?: ReactNode;
  'data-tour'?: string;
}

export const ModuleTabs = (props: ModuleTabsProps) => {
  const {
    tabs,
    defaultValue,
    value,
    onValueChange,
    children,
    className,
    rightContent,
  } = props;
  return (
    <Tabs
      defaultValue={defaultValue}
      value={value}
      onValueChange={onValueChange}
      className={cn("w-full", className)}
    >
      {/* Tab header. Edge to edge on phones and tablets (it cancels the page gutter there); from
          1024 px, where the page gutter is wider, the rule lines up with the content instead of
          running 24 px past it on both sides. */}
      <div 
        className="bg-background border-b border-border -mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0"
        data-tour={props['data-tour']}
      >
        <div className="flex items-center justify-between">
          {/* Equal columns that may shrink below their label (minmax(0, 1fr)); a plain 1fr cannot go
              narrower than its content, so the last tab was pushed off the edge on a tablet. */}
          <TabsList
            className="flex-1 min-w-0 grid h-auto p-0 bg-transparent rounded-none gap-0"
            style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <TabsTrigger
                  key={tab.id}
                  value={tab.id}
                  data-tab={tab.id}
                  className={cn(
                    // Base styles - vertical on mobile, horizontal on tablet+
                    "relative flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 md:gap-2",
                    "min-w-0 min-h-[52px] sm:min-h-[44px] md:min-h-[48px] px-0.5 sm:px-2 md:px-3 py-1.5 sm:py-2 md:py-2.5",
                    // -mb-px lets the 2 px underline sit on the bar's hairline instead of above it.
                    "rounded-none border-b-2 border-transparent -mb-px",
                    "text-muted-foreground font-medium text-xs md:text-sm",
                    "transition-colors duration-200 ease-out",
                    // Hover state
                    "hover:text-foreground hover:bg-muted/50",
                    // The tab you are on: words in the page's text colour over a 2 px orange
                    // underline. This underline is the one place the module pages use orange;
                    // no tinted block and no shadow (the shared trigger adds both by default).
                    "data-[state=active]:text-foreground data-[state=active]:font-semibold",
                    "data-[state=active]:border-accent",
                    "data-[state=active]:bg-transparent data-[state=active]:shadow-none",
                    // Focus state
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0"
                  )}
                >
                  <Icon className="w-4 h-4 flex-shrink-0" />
                  {/* Short label up to 1024 px (beside the sidebar a tablet has little more room
                      than a phone), full label from there. Either one truncates rather than
                      spilling into the next tab. */}
                  <span className="lg:hidden min-w-0 max-w-full truncate leading-tight">
                    {tab.shortLabel || tab.label}
                  </span>
                  <span className="hidden lg:inline min-w-0 max-w-full truncate">
                    {tab.label}
                  </span>
                </TabsTrigger>
              );
            })}
          </TabsList>
          {rightContent && (
            <div className="flex-shrink-0 pl-2">
              {rightContent}
            </div>
          )}
        </div>
      </div>
      
      {/* Tab content with consistent spacing */}
      <div className="mt-4 sm:mt-6">
        {children}
      </div>
    </Tabs>
  );
};

// Re-export TabsContent for convenience
export { TabsContent } from "@/components/ui/tabs";
