import { cn } from "@/lib/utils";

/** "9+" above nine: the badge is a 20 px circle, and the exact number is in the control's accessible name. */
export const formatUnread = (count: number) => (count > 9 ? "9+" : String(count));

interface UnreadBadgeProps {
  count: number;
  /** Red only for a count that needs action (a critical notification); otherwise Gulf Blue. */
  tone?: "primary" | "destructive";
  /** "corner": pinned to the top-right of an icon button. "inline": after a label, as on a tab. */
  placement?: "corner" | "inline";
  className?: string;
}

/**
 * The one unread count of the shell: the header's chat and bell, the phone header's chat, the bell panel's tabs.
 * 20 px, 12 px digits. One component so the copies cannot drift apart again.
 */
export const UnreadBadge = ({ count, tone = "primary", placement = "corner", className }: UnreadBadgeProps) => {
  if (count <= 0) return null;
  return (
    <span
      // On an icon button the button's own name carries the exact count; on a tab the digits are part of its name.
      aria-hidden={placement === "corner" ? true : undefined}
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs leading-none font-semibold tabular-nums",
        tone === "destructive" ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground",
        placement === "corner" ? "absolute -top-1 -right-1" : "ml-2",
        className,
      )}
    >
      {formatUnread(count)}
    </span>
  );
};
