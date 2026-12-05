import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TabsContent } from "@/components/ui/tabs";
import { ModuleTabs } from "@/components/common/ModuleTabs";
import { KpiRail, type KpiRailItem } from "@/components/common/KpiRail";
import { ModuleHeader } from "@/components/dashboard/ModuleHeader";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { AskRariQuickAction } from "@/components/common/AskRariQuickAction";
import { SkeletonModuleBody } from "@/components/ui/skeleton-specialized";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { 
  Brain, 
  Zap, 
  AlertTriangle, 
  Info,
  RefreshCw,
  Sparkles,
  ChevronRight,
} from "lucide-react";
import { RariVoiceInterface } from "@/components/rari/RariVoiceInterface";
import { formatDistanceToNow } from "date-fns";
import { fleetStatusCounts } from "@/lib/fleetMetrics";
import { describeError } from "@/lib/describeError";
import { formatMoneyInText } from "@/lib/alertText";
import { notificationRoute, type NotificationRoute } from "@/lib/notificationPanel";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import { systemAlertPriority, systemAlertTone } from "@/lib/systemAlerts";
import {
  SECTION_CARD,
  SECTION_CARD_EMPTY,
  SECTION_CARD_HEADER,
  SECTION_CARD_INSET,
  SECTION_CARD_LIST,
  SECTION_CARD_ROW_BUTTON,
} from "@/lib/homeSurface";
import { cn } from "@/lib/utils";

interface RariInsight {
  id: string;
  title: string;
  description: string;
  priority: string;
  action_items: unknown;
  metadata: { impact?: unknown; confidence?: unknown } | null;
  is_read: boolean;
  is_dismissed: boolean;
  created_at: string;
}

interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  created_at: string;
  data: unknown;
}

/** How many system alerts the Insights tab lists. */
const ALERTS_LISTED = 6;

export const CoreEnhanced = () => {
  // No dialogs are mounted here: the six this module used to carry (add vehicle, new booking, schedule
  // maintenance, send message, generate report, price optimisation) were left over from a removed
  // quick-action card and nothing could open them.
  const { vehicles, bookings, loading } = useLocationFilteredFleet();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [insights, setInsights] = useState<RariInsight[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [insightsLoading, setInsightsLoading] = useState(true);

  // A failed load is shown as an error with a retry, never as "No AI insights yet" / "No alerts".
  const [insightsError, setInsightsError] = useState<string | null>(null);
  const [alertsError, setAlertsError] = useState<string | null>(null);

  // Fetch real insights from rari_insights table
  const fetchData = useCallback(async () => {
    if (!user?.id) return;
    setInsightsLoading(true);

    const [insightsRes, notificationsRes] = await Promise.all([
      supabase
        .from('rari_insights')
        .select('*')
        .eq('user_id', user.id)
        .eq('is_dismissed', false)
        .order('created_at', { ascending: false })
        .limit(10),
      supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(10)
    ]);

    setInsightsError(insightsRes.error ? describeError(insightsRes.error, "Could not load insights.") : null);
    setAlertsError(notificationsRes.error ? describeError(notificationsRes.error, "Could not load alerts.") : null);
    if (insightsRes.data) {
      setInsights(insightsRes.data as unknown as RariInsight[]);
    }
    if (notificationsRes.data) {
      setNotifications(notificationsRes.data as Notification[]);
    }
    setInsightsLoading(false);
  }, [user?.id]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Fleet numbers come from src/lib/fleetMetrics.ts, the same split Pulse shows, so the two modules agree.
  // (This row used to count every confirmed booking, past and future, as "currently active".)
  const totalVehicles = vehicles.length;
  const fleet = fleetStatusCounts(vehicles, bookings, new Date());
  const unreadInsights = insights.filter(i => !i.is_read).length;

  // System alerts lists the newest few; its "unread" figure counts those rows and nothing else, so the
  // number in the heading is always one the operator can find below it.
  const listedAlerts = notifications.slice(0, ALERTS_LISTED);
  const unreadListedAlerts = listedAlerts.filter((n) => !n.read).length;
  const moreAlerts = notifications.length - listedAlerts.length;

  // Three fleet figures. Unread insights are not a fourth: the page header already says how many.
  const fleetFigures: KpiRailItem[] = [
    {
      key: "fleet-size",
      label: "Fleet size",
      value: fleet.total,
      hint: fleet.total === 0 ? "No vehicles yet" : `${fleet.maintenance} in maintenance`,
    },
    { key: "available", label: "Available now", value: fleet.available, hint: "In the lot, not in maintenance" },
    {
      // Out = on rent + late returns: a car past its return time is off the lot, never "available".
      key: "out",
      label: "Out now",
      value: fleet.out,
      hint:
        fleet.total === 0
          ? "No vehicles yet"
          : fleet.late > 0
            ? `${fleet.onRent} on rent · ${fleet.late} late`
            : `${fleet.outPct}% of the fleet right now`,
    },
  ];

  // Keyed on the stored type (src/lib/systemAlerts.ts): red for money overdue or a car not back, amber for
  // what is due soon and for damage, a neutral information icon for the rest (never the Messages icon).
  const getAlertIcon = (type: string) => {
    switch (systemAlertTone(type)) {
      case 'destructive': return <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0 text-destructive-text" aria-hidden="true" />;
      case 'warning': return <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0 text-warning-text" aria-hidden="true" />;
      default: return <Info className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" aria-hidden="true" />;
    }
  };

  // Only a raised priority earns a badge, with a sentence-case word and a state variant.
  const priorityBadge = (priority: string) =>
    priority === 'high' ? (
      <Badge variant="destructive" className="shrink-0">High</Badge>
    ) : priority === 'medium' ? (
      <Badge variant="warning" className="shrink-0">Medium</Badge>
    ) : null;

  // An alert with somewhere to land opens it, as "View details" does in the bell, and counts as read. Where each
  // type lands is notificationRoute (src/lib/notificationPanel.ts); a type with nowhere to land stays text.
  const alertRoute = (n: Notification) =>
    notificationRoute(n.type, n.data && typeof n.data === "object" ? (n.data as Record<string, unknown>) : null);
  const openAlert = (n: Notification, route: NotificationRoute) => {
    if (!n.read) {
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      void (async () => {
        const { error } = await supabase.from("notifications").update({ read: true }).eq("id", n.id);
        if (error) toast.error("Couldn't mark the alert as read", { description: describeError(error) });
      })();
    }
    const { module, ...params } = route;
    navigate(moduleIdToPath(module, params));
  };

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <ModuleHeader title="FleetCopilot™" />
        <SkeletonModuleBody figures={0} rows={4} />
      </div>
    );
  }

  return (
    <>
      <div className="space-y-4">
      {/* Page header: the module name, plus the one figure that changes (unread insights).
          The constant "Active" and pulsing "Live" chips said nothing and were removed. */}
      <ModuleHeader title="FleetCopilot™">
        {unreadInsights > 0 && (
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground tabular-nums">{unreadInsights}</span>{" "}
            unread {unreadInsights === 1 ? "insight" : "insights"}
          </p>
        )}
      </ModuleHeader>

      {/* Tabs */}
      <ModuleTabs
        tabs={[
          // Phone labels are the desktop names, shortened but never renamed.
          { id: "rari", label: "Rari", shortLabel: "Rari", icon: Brain },
          { id: "insights", label: "Insights", shortLabel: "Insights", icon: Zap },
          // No settings tab: the automation and Rari preferences it saved were read by nothing, so the
          // switches did nothing. It comes back when a setting has an effect.
        ]}
        defaultValue="rari"
      >
        <TabsContent value="rari">
          {/* No wrapping card: the voice panel and the transcript are each a surface already. */}
          <RariVoiceInterface />
        </TabsContent>

        <TabsContent value="insights" className="space-y-6">
          {/* Fleet numbers: the same split Pulse shows, as one rail */}
          {/* The same 16 px under the figures as every other module's summary row (round 5, fable-B R5-4). */}
          <KpiRail label="Fleet right now" items={fleetFigures} className="border-b border-border pb-4" />

          {/* One card per list (src/lib/homeSurface.ts), as on Home: the title and its count in the card's header row,
              the rows on hairlines inside it. items-start: an empty insights card is one line, not stretched to the
              alerts' height. */}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            {/* Insights from rari_insights: one card, one row per insight */}
            <section aria-labelledby="copilot-insights-heading" className={SECTION_CARD}>
              <div className={SECTION_CARD_HEADER}>
                <h2 id="copilot-insights-heading" className="flex items-center gap-2 text-lg font-semibold">
                  {/* The one orange mark: these are written by Rari. */}
                  <Sparkles className="h-4 w-4 text-accent-text" aria-hidden="true" />
                  AI insights
                </h2>
              </div>

              <div>
                {insightsLoading ? (
                  <LoadingRows />
                ) : insightsError ? (
                  <LoadError title="Insights could not be loaded" message={insightsError} onRetry={fetchData} />
                ) : insights.length === 0 ? (
                  // A quiet day is one line, not the largest thing on the tab.
                  <p className={SECTION_CARD_EMPTY}>
                    {totalVehicles === 0
                      ? "No insights yet. Add vehicles and Rari starts writing them here."
                      : "No insights yet. Rari adds them here as it reads your fleet data."}
                  </p>
                ) : (
                  <ul className={SECTION_CARD_LIST}>
                    {insights.slice(0, 5).map((insight) => (
                      <li key={insight.id} className={cn("flex items-start justify-between gap-3 py-3", SECTION_CARD_INSET)}>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="row-title text-sm">{insight.title}</p>
                            <AskRariQuickAction
                              variant="icon"
                              prompt={`Explain this AI insight in detail: ${insight.title}. ${insight.description}. What should I do?`}
                            />
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">{insight.description}</p>
                          {(insight.metadata?.impact || insight.metadata?.confidence) && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
                              {insight.metadata?.impact && (
                                <span className="font-medium text-foreground">{String(insight.metadata.impact)}</span>
                              )}
                              {insight.metadata?.confidence && (
                                <span className="text-muted-foreground">
                                  Confidence: {String(insight.metadata.confidence)}%
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        {/* Only a raised priority earns a pill, as in System alerts. */}
                        {priorityBadge(insight.priority)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* System alerts from notifications: one card. On a phone they come first while there are no insights. */}
            <section
              aria-labelledby="copilot-alerts-heading"
              className={cn(
                SECTION_CARD,
                !insightsLoading && !insightsError && insights.length === 0 && "order-first lg:order-none",
              )}
            >
              <div className={SECTION_CARD_HEADER}>
                <h2 id="copilot-alerts-heading" className="text-lg font-semibold">System alerts</h2>
                {unreadListedAlerts > 0 && (
                  <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                    {unreadListedAlerts} unread
                  </span>
                )}
              </div>

              <div>
                {insightsLoading ? (
                  <LoadingRows />
                ) : alertsError ? (
                  <LoadError title="Alerts could not be loaded" message={alertsError} onRetry={fetchData} />
                ) : notifications.length === 0 ? (
                  <p className={SECTION_CARD_EMPTY}>No alerts.</p>
                ) : (
                  // The list inside the card: soft hairlines, rows edge to edge on the card.
                  <ul className={SECTION_CARD_LIST}>
                    {listedAlerts.map((notification) => {
                      const priority = systemAlertPriority(notification.type);
                      const route = alertRoute(notification);
                      // Unread rows carry the bell's dot beside the text and the medium weight; read ones are regular.
                      const unread = !notification.read;
                      const content = (
                        <>
                          {getAlertIcon(notification.type)}
                          <span className="block min-w-0 flex-1">
                            <span className="flex items-start gap-2">
                              <span className={cn("min-w-0 text-sm", unread && "font-medium")}>
                                {unread && <span className="sr-only">Unread: </span>}
                                {formatMoneyInText(notification.message || notification.title)}
                              </span>
                              {unread && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />}
                            </span>
                            <span className="flex items-center justify-between mt-1">
                              <span className="text-xs text-muted-foreground">
                                {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true })}
                              </span>
                              {/* Only a raised priority earns a pill: a column of identical "low" pills carried no information. */}
                              {priorityBadge(priority)}
                            </span>
                          </span>
                        </>
                      );
                      return (
                        <li key={notification.id} className={route ? undefined : cn("flex items-start gap-3 py-3", SECTION_CARD_INSET)}>
                          {route ? (
                            <button
                              type="button"
                              onClick={() => openAlert(notification, route)}
                              className={cn("group flex items-start gap-3 py-3", SECTION_CARD_ROW_BUTTON)}
                            >
                              {content}
                              <ChevronRight
                                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground"
                                aria-hidden="true"
                              />
                            </button>
                          ) : (
                            content
                          )}
                        </li>
                      );
                    })}
                    {moreAlerts > 0 && (
                      <li className={cn("py-3 text-xs text-muted-foreground", SECTION_CARD_INSET)}>
                        Showing the latest {listedAlerts.length}. Older alerts are under the bell in the header.
                      </li>
                    )}
                  </ul>
                )}
              </div>
            </section>
          </div>
        </TabsContent>
      </ModuleTabs>
      </div>
    </>
  );
};

/** Placeholder rows inside a list's card while it loads: the card's own hairlines and inset, never a card in the card. */
const LoadingRows = () => (
  <div aria-hidden="true" data-testid="section-card-loading" className={SECTION_CARD_LIST}>
    {[0, 1, 2].map((i) => (
      <div key={i} className={cn("space-y-2 py-3", SECTION_CARD_INSET)}>
        <Skeleton className="h-4 w-48 max-w-full" />
        <Skeleton className="h-3 w-32 max-w-full" />
      </div>
    ))}
  </div>
);

const LoadError = ({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) => (
  <div role="alert" className="py-8 px-4 text-center">
    <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-destructive-text opacity-70" aria-hidden="true" />
    <p className="font-medium">{title}</p>
    <p className="text-xs text-muted-foreground mt-1">{message}</p>
    <Button variant="outline" size="sm" className="mt-3 min-h-10" onClick={onRetry}>
      <RefreshCw className="w-4 h-4 mr-2" aria-hidden="true" />
      Try again
    </Button>
  </div>
);

export default CoreEnhanced;
