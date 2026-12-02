import { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { SETTINGS_ROW_PADDING } from "./SettingsSection";

interface SettingSwitchRowProps {
  /** Ties the label to the switch: the switch gets its name, and tapping the text toggles it. */
  id: string;
  label: ReactNode;
  description?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

// One on/off setting, as a row of a SettingsSection surface: title, optional help line, switch. The whole
// text block is the switch's label, so on a touch width (below `lg`, tablets included) the target is the row
// (at least 44 px tall), not the 24 px switch alone.
export const SettingSwitchRow = ({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
  className,
}: SettingSwitchRowProps) => (
  <div className={cn(SETTINGS_ROW_PADDING, "flex items-center justify-between gap-4", className)}>
    <Label
      htmlFor={id}
      className="flex min-h-[44px] min-w-0 flex-1 cursor-pointer flex-col justify-center gap-0.5 font-normal leading-normal lg:min-h-0"
    >
      <span className="text-sm font-medium text-foreground">{label}</span>
      {description && <span className="text-sm text-muted-foreground">{description}</span>}
    </Label>
    <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
  </div>
);
