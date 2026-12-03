import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { HOME_CARD } from "@/lib/homeSurface";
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
  Globe,
  Activity as ActivityIcon,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTeamActivity } from "@/hooks/useTeamActivity";
import { useModuleNavigation } from "@/hooks/useModuleNavigation";
import { activitySystemText } from "@/lib/teamHubLabels";
import { activityRefsText, groupActivities } from "@/lib/activityGroups";
import { moduleIdToPath } from "@/lib/moduleRoutes";

/**
 * LiveActivityStrip: the last team events as hairline rows in one Home card, the same form as the brief's
 * "needs you" card above it (no timeline rail). A run of the same event is one line with its references
 * ("BK-03634 and 5 more"). Icons are drawn only when the events differ in kind, and an event from the
 * booking site has the same globe mark as in Team Hub's activity feed.
 * Reuses useTeamActivity; no new queries.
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
  marketplace_booking_approved: CalendarCheck,
};

// The wording for each event lives in src/lib/dashboardActivity.ts (describeActivity).

const toneMap: Record<string, string> = {
  booking_created: "text-primary-text",
  marketplace_booking_approved: "text-success-text",
  payment_recorded: "text-success-text",
  booking_cancelled: "text-destructive-text",
  vehicle_added: "text-primary-text",
  customer_added: "text-primary-text",
  comment_added: "text-foreground/70",
};

export const LiveActivityStrip = () => {
  const { activities, loading } = useTeamActivity({ limit: 6 });
  const nav = useModuleNavigation();
  const navigate = useNavigate();

  const groups = useMemo(() => groupActivities(activities.slice(0, 6)), [activities]);
  // An icon says something only when the rows are of different kinds.
  const kindOf = (type: string) => (activitySystemText(type) !== null ? "system" : type);
  const showIcons = new Set(groups.map((g) => kindOf(g.activityType))).size > 1;

  return (
    <section className="space-y-2" aria-label="Recent team activity">
      <h2 className="section-title text-foreground">Recent activity</h2>

      {/* The list is a card; rows run edge to edge so a row's hover fills the card's width. */}
      <div className={cn(HOME_CARD, "overflow-hidden")}>
      {loading ? (
        <div className="divide-y divide-border/60" aria-hidden="true">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex min-h-[40px] items-center gap-3 px-4 py-2 sm:px-5">
              <div className="h-2.5 w-2/3 rounded bg-muted/70 animate-pulse" />
              <div className="ml-auto h-2 w-16 rounded bg-muted/50 animate-pulse" />
            </div>
          ))}
        </div>
      ) : groups.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground sm:px-5">No team activity yet.</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {groups.map((g) => {
            const isSystem = kindOf(g.activityType) === "system";
            const Icon = isSystem ? Globe : iconMap[g.activityType] || ActivityIcon;
            const tone = isSystem ? "text-muted-foreground" : toneMap[g.activityType] || "text-muted-foreground";
            const refs = activityRefsText(g.refs, g.count);
            const when = g.createdAt ? formatDistanceToNow(new Date(g.createdAt), { addSuffix: true }) : "";
            const content = (
              <>
                {showIcons && <Icon className={cn("h-4 w-4 flex-shrink-0", tone)} aria-hidden />}
                {/* Phone and tablet: the line wraps with the time beneath. From 1024 px: one line, time
                    on the right. */}
                <span className="flex-1 min-w-0 block lg:flex lg:items-baseline lg:gap-2">
                  <span className="block text-sm text-foreground line-clamp-2 lg:line-clamp-none lg:truncate">
                    {g.actor && <span className="font-medium">{g.actor} </span>}
                    <span className={g.actor ? "text-muted-foreground" : "font-medium"}>{g.text}</span>
                    {refs && <span className="text-muted-foreground tabular-nums"> · {refs}</span>}
                  </span>
                  <span className="block text-xs text-muted-foreground tabular-nums whitespace-nowrap lg:ml-auto">
                    {when}
                  </span>
                </span>
              </>
            );
            // One booking opens it; a run of several opens Bookings, which lists them.
            const open = g.bookingId
              ? () => nav.goToBookingDetails(g.bookingId as string)
              : g.count > 1 && g.refs.length > 0
                ? () => navigate(moduleIdToPath("book"))
                : null;
            return (
              <li key={g.key}>
                {open ? (
                  <button
                    type="button"
                    onClick={open}
                    className="w-full min-h-[40px] flex items-center gap-3 px-4 py-2 text-left sm:px-5 hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="min-h-[40px] flex items-center gap-3 px-4 py-2 sm:px-5">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      </div>
    </section>
  );
};

export default LiveActivityStrip;
