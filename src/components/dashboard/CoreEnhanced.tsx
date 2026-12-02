import { useState, useEffect, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TabsContent } from "@/components/ui/tabs";
import { ModuleTabs } from "@/components/common/ModuleTabs";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { AskRariQuickAction } from "@/components/common/AskRariQuickAction";
import { SkeletonCard, SkeletonLineChart } from "@/components/ui/skeleton-card";
import { SkeletonAIInsight, SkeletonStatsRow } from "@/components/ui/skeleton-specialized";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { 
  Brain, 
  Zap, 
  AlertTriangle, 
  MessageSquare,
  Car,
  CircleCheck,
  RefreshCw,
  Settings,
  CheckCircle,
  Sparkles,
  Bell,
  Activity
} from "lucide-react";
import { AddVehicleDialog } from "@/components/dialogs/AddVehicleDialog";
import { NewBookingDialog } from "@/components/dialogs/NewBookingDialog";
import { ScheduleMaintenanceDialog } from "@/components/dialogs/ScheduleMaintenanceDialog";
import { SendMessageDialog } from "@/components/dialogs/SendMessageDialog";
import { GenerateReportDialog } from "@/components/dialogs/GenerateReportDialog";
import { PriceOptimizationDialog } from "@/components/dialogs/PriceOptimizationDialog";
import { RariVoiceInterface } from "@/components/rari/RariVoiceInterface";
import { AISettingsSection } from "@/components/dashboard/AISettingsSection";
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

  const performanceMetrics = [
    {
      label: "Fleet Size",
      value: fleet.total.toString(),
      subtitle: fleet.total === 0 ? "No vehicles yet" : `${fleet.maintenance} in maintenance`,
      icon: Activity
    },
    {
      label: "Available now",
      value: fleet.available.toString(),
      subtitle: "Not on rent, not in maintenance",
      icon: CircleCheck
    },
    {
      label: "On rent now",
      value: fleet.onRent.toString(),
      subtitle: fleet.total > 0 ? `${fleet.onRentPct}% of the fleet right now` : "No vehicles yet",
      icon: Car
    },
    {
      label: "AI Insights",
      value: unreadInsights.toString(),
      subtitle: "Unread insights",
      icon: Sparkles
    }
  ];

  const getAlertIcon = (type: string) => {
    switch (type) {
      case 'warning': return <AlertTriangle className="w-4 h-4 shrink-0 text-warning" aria-hidden="true" />;
      case 'error': return <AlertTriangle className="w-4 h-4 shrink-0 text-destructive" aria-hidden="true" />;
      case 'success': return <CheckCircle className="w-4 h-4 shrink-0 text-success" aria-hidden="true" />;
      default: return <MessageSquare className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />;
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high': return 'bg-destructive/10 text-destructive border-destructive/20';
      case 'medium': return 'bg-warning/10 text-warning-tinted border-warning/20';
      case 'low': return 'bg-success/10 text-success border-success/20';
      default: return 'bg-muted/10 text-muted-foreground border-muted/20';
    }
  };

  const getNotificationPriority = (type: string) => {
    if (type === 'alert' || type === 'error') return 'high';
    if (type === 'warning') return 'medium';
    return 'low';
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Card className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div className="space-y-2">
              <div className="h-8 w-48 bg-muted rounded animate-pulse" />
              <div className="h-4 w-32 bg-muted/60 rounded animate-pulse" />
            </div>
            <div className="h-8 w-20 bg-primary/20 rounded-full animate-pulse" />
          </div>
          <SkeletonStatsRow count={3} />
        </Card>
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
      <div className="space-y-4 sm:space-y-6">
      {/* Page header: the module name, plus the one figure that changes (unread insights).
          The constant "Active" and pulsing "Live" chips said nothing and were removed. */}
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h1 className="text-xl sm:text-2xl font-bold">FleetCopilot™</h1>
        {unreadInsights > 0 && (
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground tabular-nums">{unreadInsights}</span>{" "}
            unread {unreadInsights === 1 ? "insight" : "insights"}
          </p>
        )}
      </header>

      {/* Tabs */}
      <ModuleTabs
        tabs={[
          // Phone labels are the desktop names, shortened but never renamed.
          { id: "rari", label: "Rari", shortLabel: "Rari", icon: Brain },
          { id: "insights", label: "Insights", shortLabel: "Insights", icon: Zap },
          { id: "ai-settings", label: "AI Settings", shortLabel: "Settings", icon: Settings },
        ]}
        defaultValue="rari"
      >
        <TabsContent value="rari">
          <Card className="card-premium p-0 overflow-hidden">
            <RariVoiceInterface />
          </Card>
        </TabsContent>

        <TabsContent value="insights" className="space-y-6">
          {/* Fleet numbers, two per row on a phone */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {performanceMetrics.map((metric) => {
              const Icon = metric.icon;
              return (
                <Card key={metric.label} className="card-premium p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-2xl font-bold tabular-nums">{metric.value}</div>
                    <Icon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                  </div>
                  <div className="text-sm font-medium mb-1">{metric.label}</div>
                  <div className="text-xs text-muted-foreground">
                    {metric.subtitle}
                  </div>
                </Card>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Real AI Insights from rari_insights */}
            <Card className="card-premium p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-semibold">AI Insights</h2>
                {insights.length > 0 && (
                  <Badge className="bg-primary/10 text-primary border-primary/20">
                    <Zap className="w-3 h-3 mr-1" aria-hidden="true" />
                    {unreadInsights} unread
                  </Badge>
                )}
              </div>
              
              <div className="space-y-4">
                {insightsLoading ? (
                  <SkeletonAIInsight />
                ) : insightsError ? (
                  <LoadError title="Insights could not be loaded" message={insightsError} onRetry={fetchData} />
                ) : insights.length === 0 ? (
                  <div className="py-8 text-center text-muted-foreground">
                    <Sparkles className="w-10 h-10 mx-auto mb-3 opacity-30" aria-hidden="true" />
                    <p className="font-medium">No AI insights yet</p>
                    <p className="text-xs mt-1">
                      {totalVehicles === 0 
                        ? "Add vehicles to your fleet to start receiving insights"
                        : "Insights will appear as Rari analyzes your fleet data"}
                    </p>
                  </div>
                ) : (
                  insights.slice(0, 5).map((insight) => (
                    <div key={insight.id} className="p-4 rounded-lg bg-muted/30 border border-primary/20">
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <h3 className="font-semibold text-sm">{insight.title}</h3>
                            <AskRariQuickAction
                              variant="icon"
                              prompt={`Explain this AI insight in detail: ${insight.title}. ${insight.description}. What should I do?`}
                            />
                          </div>
                          <p className="text-xs text-muted-foreground mb-2">{insight.description}</p>
                          <div className="flex items-center space-x-4 text-xs">
                            {insight.metadata?.impact && (
                              <span className="font-medium text-success">{String(insight.metadata.impact)}</span>
                            )}
                            {insight.metadata?.confidence && (
                              <span className="text-muted-foreground">
                                Confidence: {String(insight.metadata.confidence)}%
                              </span>
                            )}
                          </div>
                        </div>
                        <Badge className={getPriorityColor(insight.priority)}>
                          {insight.priority}
                        </Badge>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>

            {/* Real System Alerts from notifications */}
            <Card className="card-premium p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-semibold">System Alerts</h2>
                {notifications.length > 0 && (
                  <Badge variant="outline" className="text-xs">
                    {notifications.filter(n => !n.read).length} unread
                  </Badge>
                )}
              </div>
              
              <div className="space-y-4">
                {insightsLoading ? (
                  <SkeletonAIInsight />
                ) : alertsError ? (
                  <LoadError title="Alerts could not be loaded" message={alertsError} onRetry={fetchData} />
                ) : notifications.length === 0 ? (
                  <div className="py-8 text-center text-muted-foreground">
                    <Bell className="w-10 h-10 mx-auto mb-3 opacity-30" aria-hidden="true" />
                    <p className="font-medium">No alerts</p>
                    <p className="text-xs mt-1">System alerts will appear here</p>
                  </div>
                ) : (
                  notifications.slice(0, 6).map((notification) => {
                    const priority = getNotificationPriority(notification.type);
                    return (
                      <div key={notification.id} className="flex items-start space-x-3 p-3 rounded-lg bg-muted/30">
                        {getAlertIcon(notification.type)}
                        <div className="flex-1">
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
                      </div>
                    );
                  })
                )}
              </div>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="ai-settings" className="space-y-6">
          <AISettingsSection />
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
  <div role="alert" className="py-8 text-center">
    <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-destructive opacity-70" aria-hidden="true" />
    <p className="font-medium">{title}</p>
    <p className="text-xs text-muted-foreground mt-1">{message}</p>
    <Button variant="outline" size="sm" className="mt-3 min-h-10" onClick={onRetry}>
      <RefreshCw className="w-4 h-4 mr-2" aria-hidden="true" />
      Try again
    </Button>
  </div>
);

export default CoreEnhanced;
