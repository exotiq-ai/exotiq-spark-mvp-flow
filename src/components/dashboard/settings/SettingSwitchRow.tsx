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

// One on/off setting, as a row of a SettingsSection surface: title, optional help line, switch. The whole ROW is
// the switch's label, the switch included, so on a touch width (below `lg`, tablets included) a tap anywhere on the
// row (at least 44 px tall), on the words or a few pixels off the 24 px switch, toggles it. A tap on the switch
// itself toggles it once: a label does not re-send a click that landed on its own control.
export const SettingSwitchRow = ({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
  className,
}: SettingSwitchRowProps) => (
  <Label
    htmlFor={id}
    data-setting-switch-row=""
    className={cn(
      SETTINGS_ROW_PADDING,
      "flex min-h-[44px] items-center justify-between gap-4 font-normal leading-normal lg:min-h-0",
      disabled ? "cursor-not-allowed" : "cursor-pointer",
      className,
    )}
  >
    <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      {description && <span className="text-sm text-muted-foreground">{description}</span>}
    </span>
    <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
  </Label>
);
