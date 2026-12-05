import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { saveBarPlacement, useTeamChatDock } from "@/lib/teamChatDock";

/**
 * The one pattern every Settings section (and every Team Hub list) is drawn with: a title, an optional one-line
 * description, then rows divided by hairlines, on the page surface itself. There is no box around a section:
 * a hairline under the title opens its rows, and that hairline is also what separates one section from the
 * next. No icon beside the heading, no grey panel, no bordered row.
 *
 *   <SettingsSection title="Email notifications" description="When we email you">
 *     <SettingSwitchRow … />            one on/off setting
 *     <SettingsRow label="…" …>…</SettingsRow>   label + help on the left, control on the right
 *     <SettingsBlock>…</SettingsBlock>   anything that is not a label/control pair (a form grid, a table)
 *   </SettingsSection>
 *
 * Rows carry vertical padding only, so their text lines up with the section title.
 */

/** Row padding, shared by every kind of row so their text lines up down the section. */
export const SETTINGS_ROW_PADDING = "py-4";

/** Hairline-divided rows on the page surface, closed by a hairline at the top and the bottom: a list that
 *  stands on its own, or a failed load with its Retry. Directly under a tab bar (Team Hub's Directory and Audit
 *  log) pass `underTabs`: the tab bar's own rule opens the list, so there is no second rule above the first row. */
export const SettingsSurface = ({
  className,
  children,
  underTabs = false,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & { underTabs?: boolean }) => (
  <div className={cn(underTabs ? "border-b border-border" : "border-y border-border", className)} {...rest}>
    {children}
  </div>
);

/** A note that must stand apart from the rows (a state to act on: add a card, payment failed, couldn't load).
 *  The one boxed element on a Settings page, and never inside a section. */
export const SettingsNotice = ({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("rounded-xl border border-border p-4 sm:p-5", className)} {...rest}>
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
  /** Classes for the rows container (not the section). */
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
      {/* With a description the action sits level with the title's first line; without one, title and action
          share one line and are centred on it (a 40 px touch button beside a 24 px title). */}
      <div
        className={cn(
          "flex flex-col gap-2 sm:flex-row sm:justify-between sm:gap-4",
          description ? "sm:items-start" : "sm:items-center",
        )}
      >
        <div className="min-w-0">
          <h2 id={headingId} className="text-base font-semibold leading-6 text-foreground">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>
      {children != null && children !== false && (
        <div className={cn("divide-y divide-border border-t border-border", surfaceClassName)}>{children}</div>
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

/** Free-form content among the rows: a form grid, an upload control, a table. Same padding as a row. */
export const SettingsBlock = ({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("py-5", className)} {...rest}>
    {children}
  </div>
);

/**
 * "Unsaved changes" for a screen reader: a polite live region that is always mounted, so the words are read out
 * when they appear (a region mounted together with its text usually is not). Visible text is separate.
 */
export const UnsavedAnnouncer = ({ unsaved }: { unsaved: boolean }) => (
  <p aria-live="polite" className="sr-only">
    {unsaved ? "Unsaved changes" : ""}
  </p>
);

/**
 * A row of buttons closing a form block: right-aligned from `sm` up, full width on a phone. A one-section form
 * ends with this as its last row, so Save is in one place from section to section.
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

const useViewport = () => {
  const read = () =>
    typeof window === "undefined" ? { width: 0, height: 0 } : { width: window.innerWidth, height: window.innerHeight };
  const [viewport, setViewport] = useState(read);
  useEffect(() => {
    const onResize = () => setViewport(read());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return viewport;
};

/**
 * The Save of a long form (Business): shown only while something differs from what is stored, fixed to the
 * bottom of the screen, so Save and "Unsaved changes" are in view wherever the operator is in the form. It is
 * fixed, not sticky: the page scrolls inside a box that clips sticky children. On a phone it sits above the
 * bottom bar (and the home indicator); from `md` up it is centred at the bottom, and while the team chat panel
 * is open it moves directly above the panel (or over it, in a window too short for that), never under it.
 * The words are announced by an always-mounted live region in the form itself; Enter in a field of the form
 * saves too (`onSubmitKey`, src/lib/submitOnEnter.ts), so a keyboard user need not tab to the bar at the end of the page.
 */
export const SettingsSaveBar = ({
  unsaved,
  saving,
  onSave,
  onDiscard,
  saveLabel = "Save changes",
}: {
  unsaved: boolean;
  saving?: boolean;
  onSave: () => void;
  onDiscard?: () => void;
  saveLabel?: string;
}) => {
  const dock = useTeamChatDock();
  const viewport = useViewport();
  const placement = saveBarPlacement(dock, viewport);
  const bar =
    unsaved && typeof document !== "undefined"
      ? // Portalled to the body, so no transformed ancestor (a page or tab animation) can re-anchor it.
        createPortal(
          <div
            role="region"
            aria-label="Unsaved changes"
            style={placement.kind === "above-chat" ? placement.style : undefined}
            className={cn(
              "fixed z-40 flex flex-col gap-3 rounded-xl border border-border bg-background p-3",
              placement.kind === "above-chat"
                ? !placement.stacked && "sm:flex-row sm:items-center sm:justify-between"
                : cn(
                    "inset-x-3 bottom-[calc(6rem+env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between",
                    "md:inset-x-auto md:bottom-6 md:left-1/2 md:w-[min(36rem,calc(100vw-3rem))] md:-translate-x-1/2",
                    // The chat panel is z-50: a bar that has no room above it is drawn over it, not under.
                    placement.kind === "over-chat" && "z-[60] shadow-lg",
                  ),
            )}
          >
            <p className="text-sm font-medium text-foreground sm:pl-1">Unsaved changes</p>
            <div className="flex gap-2">
              {onDiscard && (
                <Button variant="outline" className="flex-1 sm:flex-none" onClick={onDiscard} disabled={saving}>
                  Discard
                </Button>
              )}
              <Button className="flex-1 sm:flex-none" onClick={onSave} disabled={saving}>
                {saving ? "Saving…" : saveLabel}
              </Button>
            </div>
          </div>,
          document.body,
        )
      : null;
  return (
    <>
      <UnsavedAnnouncer unsaved={unsaved} />
      {bar}
    </>
  );
};
