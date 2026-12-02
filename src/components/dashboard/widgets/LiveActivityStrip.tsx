import { useMemo } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import {
  CalendarPlus,
  CalendarCheck,
  Calendar,
  CalendarX,
  DollarSign,
  Car,
  UserPlus,
  User,
  MessageCircle,
  LogIn,
  Settings,
  Activity as ActivityIcon,
} from "lucide-react";
import { useTeamActivity } from "@/hooks/useTeamActivity";
import { useModuleNavigation } from "@/hooks/useModuleNavigation";
import { describeActivity } from "@/lib/dashboardActivity";

/**
 * LiveActivityStrip — last 6 team events as a quiet vertical timeline.
 * Reuses useTeamActivity; no new queries. Fills the lower dashboard void
 * with a sense of "this place is alive".
 */

const iconMap: Record<string, typeof ActivityIcon> = {
  booking_created: CalendarPlus,
  booking_updated: Calendar,
  booking_cancelled: CalendarX,
  payment_recorded: DollarSign,
  vehicle_added: Car,
  vehicle_updated: Car,
  customer_added: UserPlus,
  customer_updated: User,
  comment_added: MessageCircle,
  message_sent: MessageCircle,
  login: LogIn,
  settings_updated: Settings,
  marketplace_booking_created: CalendarPlus,
  marketplace_booking_approved: CalendarCheck,
};

// The wording for each event lives in src/lib/dashboardActivity.ts (describeActivity).

const toneMap: Record<string, string> = {
  booking_created: "text-primary",
  marketplace_booking_created: "text-primary",
  marketplace_booking_approved: "text-success-text",
  payment_recorded: "text-success-text",
  booking_cancelled: "text-destructive-text",
  vehicle_added: "text-primary",
  customer_added: "text-primary",
  comment_added: "text-foreground/70",
};

export const LiveActivityStrip = () => {
  const { activities, loading } = useTeamActivity({ limit: 6 });
  const nav = useModuleNavigation();

  const items = useMemo(() => activities.slice(0, 6), [activities]);

  return (
    <section className="space-y-3" aria-label="Recent team activity">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Recent activity
        </h2>
      </div>

      <div className="rounded-xl border border-border/60 bg-card/40 px-4 sm:px-5 py-3">
        {loading ? (
          <div className="space-y-3 py-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 animate-pulse">
                <div className="h-7 w-7 rounded-full bg-muted/70" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-2.5 w-2/3 bg-muted/70 rounded" />
                  <div className="h-2 w-1/3 bg-muted/50 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex items-center gap-3 py-4 text-sm text-muted-foreground">
            <ActivityIcon className="h-4 w-4" />
            No team activity yet.
          </div>
        ) : (
          <ol className="relative space-y-1.5 py-1">
            {/* hairline rail */}
            <span
              aria-hidden
              className="absolute left-[13px] top-2 bottom-2 w-px bg-border/60"
            />
            {items.map((a, i) => {
              const Icon = iconMap[a.activity_type] || ActivityIcon;
              const tone = toneMap[a.activity_type] || "text-muted-foreground";
              const line = describeActivity(a);
              const when = a.created_at
                ? formatDistanceToNow(new Date(a.created_at), { addSuffix: true })
                : "";
              const bookingId = line.bookingId;
              const content = (
                <>
                  <span
                    className={cn(
                      "relative z-10 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full",
                      "bg-background border border-border/60",
                      tone,
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
                  </span>
                  {/* Phone: the line wraps to two rows with the time beneath, so six rows do not
                      all truncate to the same few words. From 640 px: one line, time on the right. */}
                  <span className="flex-1 min-w-0 block sm:flex sm:items-baseline sm:gap-2">
                    <span className="block text-sm text-foreground line-clamp-2 sm:line-clamp-none sm:truncate">
                      {line.actor && <span className="font-medium">{line.actor} </span>}
                      <span className={line.actor ? "text-muted-foreground" : "font-medium"}>
                        {line.text}
                      </span>
                      {line.detail && (
                        <span className="text-muted-foreground tabular-nums"> · {line.detail}</span>
                      )}
                    </span>
                    <span className="block text-xs text-muted-foreground tabular-nums whitespace-nowrap sm:ml-auto">
                      {when}
                    </span>
                  </span>
                </>
              );
              return (
                <motion.li
                  key={a.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: i * 0.04 }}
                  className="relative"
                >
                  {bookingId ? (
                    <button
                      type="button"
                      onClick={() => nav.goToBookingDetails(bookingId)}
                      className="w-full min-h-[40px] flex items-center gap-3 text-left rounded-md hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {content}
                    </button>
                  ) : (
                    <div className="min-h-[40px] flex items-center gap-3">{content}</div>
                  )}
                </motion.li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
};

export default LiveActivityStrip;
