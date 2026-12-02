import { useState, useEffect, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TabsContent } from "@/components/ui/tabs";
import { ModuleTabs } from "@/components/common/ModuleTabs";
import { KpiRail, type KpiRailItem } from "@/components/common/KpiRail";
import { ModuleHeader } from "@/components/dashboard/ModuleHeader";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { AskRariQuickAction } from "@/components/common/AskRariQuickAction";
import { SkeletonCard, SkeletonLineChart } from "@/components/ui/skeleton-card";
import { SkeletonAIInsight } from "@/components/ui/skeleton-specialized";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { 
  Brain, 
  Zap, 
  AlertTriangle, 
  MessageSquare,
  RefreshCw,
  CheckCircle,
  Sparkles,
  Bell
} from "lucide-react";
import { AddVehicleDialog } from "@/components/dialogs/AddVehicleDialog";
import { NewBookingDialog } from "@/components/dialogs/NewBookingDialog";
import { ScheduleMaintenanceDialog } from "@/components/dialogs/ScheduleMaintenanceDialog";
import { SendMessageDialog } from "@/components/dialogs/SendMessageDialog";
import { GenerateReportDialog } from "@/components/dialogs/GenerateReportDialog";
import { PriceOptimizationDialog } from "@/components/dialogs/PriceOptimizationDialog";
import { RariVoiceInterface } from "@/components/rari/RariVoiceInterface";
import { formatDistanceToNow } from "date-fns";
import { fleetStatusCounts } from "@/lib/fleetMetrics";
import { describeError } from "@/lib/describeError";

interface RariInsight {
  id: string;
  title: string;
  description: string;
  priority: string;
  action_items: any;
  metadata: any;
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
  data: any;
}

export const CoreEnhanced = () => {
  const { vehicles, bookings, createVehicle, createBooking, createMaintenance, sendMessage, generateReport, applyPriceOptimization, loading } = useLocationFilteredFleet();
  const { user } = useAuth();
  
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [showCreateBooking, setShowCreateBooking] = useState(false);
  const [showScheduleMaintenance, setShowScheduleMaintenance] = useState(false);
  const [showSendMessage, setShowSendMessage] = useState(false);
  const [showGenerateReport, setShowGenerateReport] = useState(false);
  const [showUpdatePricing, setShowUpdatePricing] = useState(false);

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

  // Three fleet figures. Unread insights are not a fourth: the page header already says how many.
  const fleetFigures: KpiRailItem[] = [
    {
      key: "fleet-size",
      label: "Fleet size",
      value: fleet.total,
      hint: fleet.total === 0 ? "No vehicles yet" : `${fleet.maintenance} in maintenance`,
    },
    { key: "available", label: "Available now", value: fleet.available, hint: "Not on rent, not in maintenance" },
    {
      key: "on-rent",
      label: "On rent now",
      value: fleet.onRent,
      hint: fleet.total > 0 ? `${fleet.onRentPct}% of the fleet right now` : "No vehicles yet",
    },
  ];

  const getAlertIcon = (type: string) => {
    switch (type) {
      case 'warning': return <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0 text-warning-text" aria-hidden="true" />;
      case 'error': return <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0 text-destructive-text" aria-hidden="true" />;
      case 'success': return <CheckCircle className="mt-0.5 w-4 h-4 shrink-0 text-success-text" aria-hidden="true" />;
      default: return <MessageSquare className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" aria-hidden="true" />;
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high': return 'bg-destructive/10 text-destructive-text border-destructive/20';
      case 'medium': return 'bg-warning/10 text-warning-text border-warning/20';
      // A low priority is not a success: neutral.
      default: return 'bg-muted text-muted-foreground border-border';
    }
  };

  const getNotificationPriority = (type: string) => {
    if (type === 'alert' || type === 'error') return 'high';
    if (type === 'warning') return 'medium';
    return 'low';
  };

  if (loading) {
    return (
      <div className="space-y-4 sm:space-y-6" aria-busy="true">
        <ModuleHeader title="FleetCopilot™" />
        <div className="h-12 bg-muted/50 rounded-lg animate-pulse" />
        <SkeletonAIInsight />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SkeletonLineChart height={200} />
          <SkeletonCard />
        </div>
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
          <KpiRail label="Fleet right now" items={fleetFigures} className="border-b border-border/60 pb-4" />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Insights from rari_insights: one surface, one flat row per insight */}
            <Card variant="flat" className="overflow-hidden">
              <h2 className="flex items-center gap-2 px-4 pt-4 text-lg font-semibold sm:px-6 sm:pt-5">
                {/* The one orange mark: these are written by Rari. */}
                <Sparkles className="h-4 w-4 text-accent-text" aria-hidden="true" />
                AI insights
              </h2>

              <div className="mt-3">
                {insightsLoading ? (
                  <div className="px-4 pb-4 sm:px-6"><SkeletonAIInsight /></div>
                ) : insightsError ? (
                  <LoadError title="Insights could not be loaded" message={insightsError} onRetry={fetchData} />
                ) : insights.length === 0 ? (
                  <div className="py-8 px-4 text-center text-muted-foreground">
                    <Sparkles className="w-10 h-10 mx-auto mb-3 opacity-30" aria-hidden="true" />
                    <p className="font-medium">No AI insights yet</p>
                    <p className="text-xs mt-1">
                      {totalVehicles === 0 
                        ? "Add vehicles to your fleet to start receiving insights"
                        : "Insights will appear as Rari analyzes your fleet data"}
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-border/60 border-t border-border/60">
                    {insights.slice(0, 5).map((insight) => (
                      <li key={insight.id} className="flex items-start justify-between gap-3 px-4 py-3 sm:px-6">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <h3 className="font-semibold text-sm">{insight.title}</h3>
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
                        {(insight.priority === 'high' || insight.priority === 'medium') && (
                          <Badge className={getPriorityColor(insight.priority)}>
                            {insight.priority}
                          </Badge>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>

            {/* System alerts from notifications */}
            <Card variant="flat" className="overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-4 pt-4 sm:px-6 sm:pt-5">
                <h2 className="text-lg font-semibold">System alerts</h2>
                {notifications.length > 0 && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {notifications.filter(n => !n.read).length} unread
                  </span>
                )}
              </div>

              <div className="mt-3">
                {insightsLoading ? (
                  <div className="px-4 pb-4 sm:px-6"><SkeletonAIInsight /></div>
                ) : alertsError ? (
                  <LoadError title="Alerts could not be loaded" message={alertsError} onRetry={fetchData} />
                ) : notifications.length === 0 ? (
                  <div className="py-8 px-4 text-center text-muted-foreground">
                    <Bell className="w-10 h-10 mx-auto mb-3 opacity-30" aria-hidden="true" />
                    <p className="font-medium">No alerts</p>
                    <p className="text-xs mt-1">System alerts will appear here</p>
                  </div>
                ) : (
                  <ul className="divide-y divide-border/60 border-t border-border/60">
                    {notifications.slice(0, 6).map((notification) => {
                      const priority = getNotificationPriority(notification.type);
                      return (
                        <li key={notification.id} className="flex items-start gap-3 px-4 py-3 sm:px-6">
                          {getAlertIcon(notification.type)}
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium">{notification.message || notification.title}</div>
                            <div className="flex items-center justify-between mt-1">
                              <div className="text-xs text-muted-foreground">
                                {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true })}
                              </div>
                              {/* Only a raised priority earns a pill: a column of identical "low" pills carried no information. */}
                              {priority !== 'low' && (
                                <Badge className={getPriorityColor(priority)}>
                                  {priority}
                                </Badge>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </Card>
          </div>
        </TabsContent>
      </ModuleTabs>

      {/* All Dialogs */}
      <AddVehicleDialog
        open={showAddVehicle}
        onOpenChange={setShowAddVehicle}
        onSubmit={createVehicle}
      />
      
      <NewBookingDialog
        open={showCreateBooking}
        onOpenChange={setShowCreateBooking}
        vehicles={vehicles}
        onSubmit={createBooking}
      />
      
      <ScheduleMaintenanceDialog
        open={showScheduleMaintenance}
        onOpenChange={setShowScheduleMaintenance}
        vehicles={vehicles}
        onSubmit={createMaintenance}
      />
      
      <SendMessageDialog
        open={showSendMessage}
        onOpenChange={setShowSendMessage}
        bookings={bookings}
        onSubmit={sendMessage}
      />
      
      <GenerateReportDialog
        open={showGenerateReport}
        onOpenChange={setShowGenerateReport}
        onGenerate={generateReport}
      />
      
      <PriceOptimizationDialog
        open={showUpdatePricing}
        onOpenChange={setShowUpdatePricing}
        vehicles={vehicles}
        onApply={applyPriceOptimization}
      />
      </div>
    </>
  );
};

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
