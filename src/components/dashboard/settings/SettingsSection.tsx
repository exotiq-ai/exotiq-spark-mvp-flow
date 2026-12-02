import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * The one pattern every Settings section is drawn with: a title, an optional one-line description, then
 * divided rows inside ONE surface. No icon beside the heading, no grey panel inside the surface, no bordered
 * row inside it: the hairline between rows is the only grouping device.
 *
 *   <SettingsSection title="Email notifications" description="When we email you">
 *     <SettingSwitchRow … />            one on/off setting
 *     <SettingsRow label="…" …>…</SettingsRow>   label + help on the left, control on the right
 *     <SettingsBlock>…</SettingsBlock>   anything that is not a label/control pair (a form grid, a table)
 *   </SettingsSection>
 */

/** Row padding, shared by every kind of row so their text lines up down the surface. */
export const SETTINGS_ROW_PADDING = "px-4 py-4 sm:px-5";

/** The surface on its own, for a state that is not a titled section (a failed load with its Retry). */
export const SettingsSurface = ({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn("overflow-hidden rounded-xl border border-border bg-card text-card-foreground", className)}
    {...rest}
  >
    {children}
  </div>
);

interface SettingsSectionProps {
  title: ReactNode;
  /** One line under the title. */
  description?: ReactNode;
  /** Sits at the right of the title: a status badge, or the section's one action. */
  action?: ReactNode;
  children?: ReactNode;
  /** Classes for the surface (not the section). */
  surfaceClassName?: string;
  className?: string;
  /** Set to give the heading a known id (for aria-labelledby from elsewhere). */
  headingId?: string;
}

export const SettingsSection = ({
  title,
  description,
  action,
  children,
  surfaceClassName,
  className,
  headingId,
}: SettingsSectionProps) => {
  // A plain <section>, not a named region: a page of six named landmarks is noise for a screen reader, and a
  // region called "Business name" would answer to the same name as the field inside it. The h2 is the way in.
  return (
    <section className={cn("space-y-3", className)}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h2 id={headingId} className="text-base font-semibold leading-6 text-foreground">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>
      {children != null && children !== false && (
        <SettingsSurface className={cn("divide-y divide-border", surfaceClassName)}>{children}</SettingsSurface>
      )}
    </section>
  );
};

interface SettingsRowProps {
  label: ReactNode;
  /** Help text under the label. */
  description?: ReactNode;
  /** Id of the control this row labels: the label becomes a real <label for>. */
  htmlFor?: string;
  /** Id for the help text, so the control can point at it with aria-describedby. */
  descriptionId?: string;
  /** Shown before the label text: a status dot or a small logo. Never a decorative icon. */
  leading?: ReactNode;
  /** The control: right of the text from `sm` up, under it on a phone. */
  children?: ReactNode;
  /** Keep the control beside the text on a phone too (for one small control such as a badge). */
  inline?: boolean;
  className?: string;
}

export const SettingsRow = ({
  label,
  description,
  htmlFor,
  descriptionId,
  leading,
  children,
  inline = false,
  className,
}: SettingsRowProps) => (
  <div
    className={cn(
      SETTINGS_ROW_PADDING,
      "flex gap-3 sm:gap-6",
      inline ? "items-center justify-between" : "flex-col sm:flex-row sm:items-center sm:justify-between",
      className,
    )}
  >
    <div className="flex min-w-0 flex-1 items-start gap-3">
      {leading && <div className="mt-0.5 shrink-0">{leading}</div>}
      <div className="min-w-0 flex-1">
        {htmlFor ? (
          <Label htmlFor={htmlFor} className="text-sm font-medium leading-5 text-foreground">
            {label}
          </Label>
        ) : (
          <div className="text-sm font-medium leading-5 text-foreground">{label}</div>
        )}
        {description && (
          <div id={descriptionId} className="mt-0.5 text-sm text-muted-foreground">
            {description}
          </div>
        )}
      </div>
    </div>
    {children != null && children !== false && (
      <div className={cn("flex shrink-0 flex-wrap items-center gap-2", !inline && "sm:justify-end")}>{children}</div>
    )}
  </div>
);

/** Free-form content inside the surface: a form grid, an upload control, a table. Same padding as a row. */
export const SettingsBlock = ({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("px-4 py-5 sm:px-5", className)} {...rest}>
    {children}
  </div>
);

/**
 * A row of buttons closing a form block: right-aligned from `sm` up, full width on a phone. Every Settings
 * form ends with this as the last block of its surface, so Save is in one place from section to section.
 * Pass `unsaved` on a form that is written only by its Save button: "Unsaved changes" then shows beside the
 * button while the form differs from what is stored (and is announced, as a polite live region).
 */
export const SettingsActions = ({
  className,
  children,
  unsaved,
}: {
  className?: string;
  children: ReactNode;
  unsaved?: boolean;
}) => (
  <div className={cn("flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3", className)}>
    {unsaved !== undefined && (
      <p aria-live="polite" className={cn("text-sm text-muted-foreground", !unsaved && "sr-only")}>
        {unsaved ? "Unsaved changes" : ""}
      </p>
    )}
    {children}
  </div>
);

/**
 * The Save of a form that spans several sections (Business, Notifications): a closing surface of its own, so
 * the button sits where it does in a one-section form (last block of a surface, at the right) instead of
 * floating under the page.
 */
export const SettingsFormActions = ({ children, unsaved }: { children: ReactNode; unsaved?: boolean }) => (
  <SettingsSurface>
    <SettingsBlock className="py-4">
      <SettingsActions unsaved={unsaved}>{children}</SettingsActions>
    </SettingsBlock>
  </SettingsSurface>
);
