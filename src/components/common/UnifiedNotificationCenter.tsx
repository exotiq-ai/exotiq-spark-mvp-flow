import { useState, useEffect, useMemo } from "react";
import { motion, PanInfo, useMotionValue, useTransform } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { UnreadBadge } from "./UnreadBadge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Bell,
  Check,
  AlertTriangle,
  Info,
  CheckCircle,
  X,
  Trash2,
  Sparkles,
  TrendingUp,
  Calendar,
  Shield,
  AlertCircle,
  DollarSign,
  Wrench,
  FileText,
  Settings,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useFleet } from "@/contexts/FleetContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { NotificationPreferences, useNotificationPreferences } from "./NotificationPreferences";
import { useNotifications } from "@/hooks/useNotifications";
import { useSearchParams } from "react-router-dom";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatMoneyInText } from "@/lib/alertText";
import { AI_LEVEL_LABEL, clearAllDescription } from "@/lib/notificationPanel";
import { useMoney } from "@/hooks/useMoney";

interface SystemNotification {
  id: string;
  type: "info" | "warning" | "success" | "error";
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  category: "system";
  data?: Record<string, any> | null;
  notificationType?: string;
}

interface AIAlert {
  id: string;
  type: "critical" | "high" | "medium" | "info";
  category: "pricing" | "utilization" | "maintenance" | "compliance" | "demand" | "damage";
  title: string;
  description: string;
  action?: string;
  timestamp: Date;
  read: boolean;
}

type UnifiedNotification = SystemNotification | AIAlert;

const isAIAlert = (notification: UnifiedNotification): notification is AIAlert => {
  return 'category' in notification && notification.category !== 'system';
};

// The header's actions: a 40 px icon square below sm, a text button from sm, 40 px until lg, compact from lg.
const HEADER_ACTION = "h-10 w-10 px-0 sm:w-auto sm:px-3 lg:h-8 text-xs";

export const UnifiedNotificationCenter = ({ onNavigate }: { onNavigate?: (module: string) => void }) => {
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const { vehicles, bookings, customers, damageClaims, inspections } = useFleet();
  const { prefs, isInQuietHours } = useNotificationPreferences();
  const { notifications: dbNotifications, markAsRead: markDbRead, markAllAsRead: markAllDbRead, deleteNotification: deleteDbNotification, clearAll: clearAllDb } = useNotifications();
  const [, setNotifSearchParams] = useSearchParams();
  const { money } = useMoney();
  
  const systemNotifications = useMemo<SystemNotification[]>(() => {
    const tone = (t: string): SystemNotification['type'] => {
      if (t === 'booking_update' || t === 'booking') return 'info';
      if (t === 'payment' || t === 'identity_verified') return 'success';
      if (t === 'damage_claim' || t === 'damage' || t === 'identity_manual_review') return 'error';
      if (t === 'identity_requires_input') return 'warning';
      return 'info';
    };
    return dbNotifications.map(n => ({
      id: n.id,
      type: tone(n.type),
      title: n.title,
      message: n.message,
      timestamp: n.timestamp,
      read: n.read,
      category: 'system' as const,
      data: n.data,
      notificationType: n.type,
    }));
  }, [dbNotifications]);


  // AI insights are worked out here from fleet data, never stored: dismissing one or marking it read is held for
  // this session only and never reaches the database.
  const [dismissedAlerts, setDismissedAlerts] = useState<Set<string>>(new Set());
  const [readAlerts, setReadAlerts] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<string>("all");
  const [open, setOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // Haptic feedback when opening/closing
  useEffect(() => {
    if (open && isMobile && navigator.vibrate) {
      navigator.vibrate(5);
    }
  }, [open, isMobile]);

  const shouldShowNotification = (notification: UnifiedNotification): boolean => {
    // Always show critical alerts
    if (isAIAlert(notification) && notification.type === 'critical' && prefs.enableCriticalAlerts) {
      return true;
    }

    // Check quiet hours for non-critical
    if (isInQuietHours()) {
      return false;
    }

    // Check preferences
    if (isAIAlert(notification)) {
      if (!prefs.enableAIInsights) return false;
      if (notification.type === 'high' && !prefs.enableWarnings) return false;
      if (notification.type === 'medium' && !prefs.enableInfoAlerts) return false;
      if (notification.type === 'info' && !prefs.enableInfoAlerts) return false;
    } else {
      if (!prefs.enableSystemNotifications) return false;
      if (notification.type === 'warning' && !prefs.enableWarnings) return false;
      if (notification.type === 'info' && !prefs.enableInfoAlerts) return false;
      if (notification.type === 'error' && !prefs.enableCriticalAlerts) return false;
    }

    return true;
  };

  // Generate AI alerts from fleet data
  const aiAlerts = useMemo(() => {
    const alerts: AIAlert[] = [];
    const now = new Date();

    // High: Unresolved damage claims
    const unresolvedClaims = damageClaims.filter(c => c.claim_status !== 'resolved').length;
    if (unresolvedClaims > 0) {
      const id = 'unresolved-claims';
      alerts.push({
        id,
        type: 'high',
        category: 'damage',
        title: 'Unresolved damage claims',
        description: `${unresolvedClaims} damage claim${unresolvedClaims > 1 ? 's' : ''} require attention`,
        action: 'vault',
        timestamp: now,
        read: readAlerts.has(id)
      });
    }

    // High: Pricing opportunities
    const highValueVehicles = vehicles.filter(v => v.current_rate && v.current_rate > 1000);
    if (highValueVehicles.length > 0) {
      const potentialRevenue = Math.floor(highValueVehicles.length * 150);
      const id = 'pricing-opportunity';
      alerts.push({
        id,
        type: 'high',
        category: 'pricing',
        title: 'Dynamic pricing opportunity',
        description: `${highValueVehicles.length} premium vehicles could benefit from AI pricing optimization (+${money(potentialRevenue)}/week)`,
        action: 'motoriq',
        timestamp: now,
        read: readAlerts.has(id)
      });
    }

    // Medium: Low utilization
    const availableVehicles = vehicles.filter(v => v.status === 'available');
    if (availableVehicles.length > vehicles.length * 0.4) {
      const id = 'low-utilization';
      alerts.push({
        id,
        type: 'medium',
        category: 'utilization',
        title: 'Fleet utilization below target',
        description: `${availableVehicles.length} vehicles available - consider promotional pricing`,
        action: 'pulse',
        timestamp: now,
        read: readAlerts.has(id)
      });
    }

    return alerts.filter(a => !dismissedAlerts.has(a.id));
  }, [vehicles, damageClaims, dismissedAlerts, readAlerts, money]);

  // Combine all notifications
  const allNotifications = useMemo(() => {
    return [...systemNotifications, ...aiAlerts].sort((a, b) => {
      const timeA = isAIAlert(a) ? a.timestamp.getTime() : new Date().getTime();
      const timeB = isAIAlert(b) ? b.timestamp.getTime() : new Date().getTime();
      return timeB - timeA;
    });
  }, [systemNotifications, aiAlerts]);

  const unreadCount = allNotifications.filter((n) => !n.read && shouldShowNotification(n)).length;
  const criticalCount = aiAlerts.filter(a => a.type === 'critical' && !a.read && shouldShowNotification(a)).length;

  // Update app badge count
  useEffect(() => {
    if ('setAppBadge' in navigator) {
      if (unreadCount > 0) {
        (navigator as any).setAppBadge(unreadCount);
      } else {
        (navigator as any).clearAppBadge();
      }
    }
  }, [unreadCount]);

  const getSystemIcon = (type: string, nType?: string) => {
    if (nType === 'identity_verified') return <Shield className="w-4 h-4 text-success" />;
    if (nType === 'identity_manual_review') return <Shield className="w-4 h-4 text-destructive" />;
    if (nType === 'identity_requires_input') return <Shield className="w-4 h-4 text-warning" />;
    switch (type) {
      case "warning":
        return <AlertTriangle className="w-4 h-4 text-warning" />;
      case "error":
        return <AlertTriangle className="w-4 h-4 text-destructive" />;
      case "success":
        return <CheckCircle className="w-4 h-4 text-success" />;
      default:
        return <Info className="w-4 h-4 text-primary" />;
    }
  };


  // Orange marks an AI insight (the darker text orange: the icon stands alone).
  const getAIIcon = (category: string) => {
    switch (category) {
      case 'pricing':
        return <DollarSign className="w-4 h-4 text-accent-text" />;
      case 'utilization':
        return <TrendingUp className="w-4 h-4 text-accent-text" />;
      case 'maintenance':
        return <Wrench className="w-4 h-4 text-accent-text" />;
      case 'compliance':
        return <Shield className="w-4 h-4 text-accent-text" />;
      case 'demand':
        return <Calendar className="w-4 h-4 text-accent-text" />;
      case 'damage':
        return <AlertCircle className="w-4 h-4 text-accent-text" />;
      default:
        return <Sparkles className="w-4 h-4 text-accent-text" />;
    }
  };

  const getTypeColor = (type: string) => {
    switch (type) {
      case 'critical':
        return 'bg-destructive/10 text-destructive-text border-destructive/30';
      case 'high':
        return 'bg-warning/10 text-warning-text border-warning/30';
      case 'medium':
        return 'bg-primary/10 text-primary-text border-primary/30';
      default:
        return 'bg-muted text-muted-foreground border-border';
    }
  };

  // Decided by the item's kind: an insight changes local state only; a stored notification goes to the
  // database, and the insights change only once a mixed action ("Mark all read", "Clear all") has worked there.
  const markAsRead = (notification: UnifiedNotification) => {
    if (isAIAlert(notification)) {
      setReadAlerts(prev => new Set([...prev, notification.id]));
      return;
    }
    void markDbRead(notification.id);
  };

  const markAllAsRead = async () => {
    if (navigator.vibrate) navigator.vibrate(5);
    if (systemNotifications.some(n => !n.read) && !(await markAllDbRead())) return;
    setReadAlerts(prev => new Set([...prev, ...aiAlerts.map(a => a.id)]));
  };

  const deleteNotification = (notification: UnifiedNotification) => {
    if (isAIAlert(notification)) {
      setDismissedAlerts(prev => new Set([...prev, notification.id]));
      return;
    }
    void deleteDbNotification(notification.id);
  };

  const clearAll = async () => {
    if (navigator.vibrate) navigator.vibrate([10, 50, 10]);
    if (systemNotifications.length > 0 && !(await clearAllDb())) return;
    setDismissedAlerts(prev => new Set([...prev, ...aiAlerts.map(a => a.id)]));
  };

  const handleAlertAction = (alert: AIAlert) => {
    if (alert.action && onNavigate) {
      onNavigate(alert.action);
      setOpen(false);
      if (navigator.vibrate) navigator.vibrate(10);
    }
  };

  const handleSystemAction = (notification: SystemNotification) => {
    const data = notification.data;
    if (!data) return;
    const nType = notification.notificationType;
    const params: Record<string, string> = {};

    if (nType === 'booking' || nType === 'booking_update') {
      params.module = 'book';
      if (data.booking_id) params.bookingId = data.booking_id;
    } else if (nType === 'payment') {
      params.module = 'book';
      params.view = 'payments';
      if (data.booking_id) params.bookingId = data.booking_id;
    } else if (nType === 'damage' || nType === 'damage_claim') {
      params.module = 'vault';
      params.view = 'claims';
      if (data.claim_id) params.damageClaimId = data.claim_id;
    } else if (nType === 'maintenance') {
      params.module = 'fleet';
      params.tab = 'maintenance';
    } else if (nType === 'tenant_document_sent' || nType === 'tenant_document_signed') {
      params.module = 'vault';
      if (data.tenant_document_id) params.sign = String(data.tenant_document_id);
    } else if (nType === 'identity_manual_review' || nType === 'identity_verified' || nType === 'identity_requires_input') {
      params.module = 'vault';
      params.view = 'verification';
      if (data.customer_id) params.customerId = String(data.customer_id);
    } else {

      return;
    }

    setNotifSearchParams(params);
    setOpen(false);
    if (navigator.vibrate) navigator.vibrate(10);
  };

  const formatTimestamp = (timestamp: Date | string): string => {
    if (typeof timestamp === 'string') return timestamp;
    
    const now = new Date();
    const diff = now.getTime() - timestamp.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  };

  const handleSwipeDismiss = (notification: UnifiedNotification, info: PanInfo) => {
    const swipeThreshold = 100;
    const velocity = info.velocity.x;
    const offset = info.offset.x;

    // Dismiss if swiped more than threshold or with high velocity
    if (Math.abs(offset) > swipeThreshold || Math.abs(velocity) > 500) {
      // Haptic feedback
      if (navigator.vibrate) {
        navigator.vibrate(10);
      }
      deleteNotification(notification);
    }
  };

  const renderNotificationContent = (notifications: UnifiedNotification[]) => {
    const filteredNotifications = notifications.filter(shouldShowNotification);
    
    if (filteredNotifications.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Bell className="w-12 h-12 mb-2 opacity-20" />
          <p className="text-sm">No notifications</p>
          {isInQuietHours() && (
            <p className="text-xs mt-2">Quiet hours active</p>
          )}
        </div>
      );
    }

    return (
      <div className="divide-y">
        {filteredNotifications.map((notification) => {
          const isAI = isAIAlert(notification);

          return (
            <motion.div
              key={notification.id}
              drag={isMobile ? "x" : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.2}
              onDragEnd={isMobile ? (_: any, info: PanInfo) => handleSwipeDismiss(notification, info) : undefined}
              whileDrag={isMobile ? { cursor: "grabbing", scale: 0.98 } : undefined}
              className={`p-4 hover:bg-muted/30 transition-smooth ${
                isMobile ? "cursor-grab active:cursor-grabbing touch-manipulation" : ""
              } ${!notification.read ? "bg-primary/5" : ""}`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-start space-x-3 flex-1">
                  <div className="mt-0.5">
                    {isAI ? getAIIcon(notification.category) : getSystemIcon(notification.type, notification.notificationType)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center space-x-2">
                      <h4 className="text-sm font-medium">
                        {formatMoneyInText(notification.title)}
                      </h4>
                      {isAI && (
                        <Badge variant="outline" className={`text-xs px-1.5 py-0 ${getTypeColor(notification.type)}`}>
                          {AI_LEVEL_LABEL[notification.type]}
                        </Badge>
                      )}
                      {!notification.read && (
                        <div className="w-2 h-2 rounded-full bg-primary flex-shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {formatMoneyInText(isAI ? notification.description : notification.message)}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {formatTimestamp(isAI ? notification.timestamp : notification.timestamp)}
                    </p>
                    {isAI && notification.action && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-2 h-10 lg:h-7 text-xs"
                        onClick={() => {
                          if (navigator.vibrate) navigator.vibrate(5);
                          handleAlertAction(notification);
                        }}
                      >
                        View details
                      </Button>
                    )}
                    {!isAI && (notification as SystemNotification).data && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-2 h-10 lg:h-7 text-xs"
                        onClick={() => {
                          if (navigator.vibrate) navigator.vibrate(5);
                          handleSystemAction(notification as SystemNotification);
                        }}
                      >
                        View details
                      </Button>
                    )}
                  </div>
                </div>
                <div className="flex items-center space-x-1 ml-2">
                  {!notification.read && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-10 w-10 lg:h-7 lg:w-7"
                      aria-label={`Mark as read: ${notification.title}`}
                      onClick={() => {
                        if (navigator.vibrate) navigator.vibrate(5);
                        markAsRead(notification);
                      }}
                    >
                      <Check className="h-3 w-3" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-10 w-10 lg:h-7 lg:w-7"
                    aria-label={`Delete notification: ${notification.title}`}
                    onClick={() => {
                      if (navigator.vibrate) navigator.vibrate(10);
                      deleteNotification(notification);
                    }}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    );
  };

  const contentComponent = (
    <div className="flex flex-col h-full">
      {/* Below sm the three actions are 40 px icon buttons (the label stays as their name), so the row fits a
          320 px phone; from sm they are text buttons, 40 px until lg. */}
      <div className="flex items-center justify-between p-4 border-b">
        <h3 className="shrink-0 font-semibold">Notifications</h3>
        <div className="flex items-center space-x-2">
          <Button
            variant="ghost"
            size="sm"
            title="Settings"
            onClick={() => {
              if (navigator.vibrate) navigator.vibrate(5);
              setPrefsOpen(true);
            }}
            className={HEADER_ACTION}
          >
            <Settings className="w-3 h-3 sm:mr-1" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Settings</span>
          </Button>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              title="Mark all read"
              onClick={markAllAsRead}
              className={HEADER_ACTION}
            >
              <Check className="w-3 h-3 sm:mr-1" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Mark all read</span>
            </Button>
          )}
          {allNotifications.filter(shouldShowNotification).length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              title="Clear all"
              onClick={() => setConfirmClearOpen(true)}
              className={HEADER_ACTION}
            >
              <Trash2 className="w-3 h-3 sm:mr-1" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Clear all</span>
            </Button>
          )}
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col">
        <TabsList className="mx-4 mt-4 h-12 lg:h-10">
          <TabsTrigger value="all" className="flex-1 min-h-[40px] lg:min-h-0">
            All
            <UnreadBadge count={unreadCount} placement="inline" />
          </TabsTrigger>
          <TabsTrigger value="ai" className="flex-1 min-h-[40px] lg:min-h-0">
            <Sparkles className="w-3 h-3 mr-1" />
            AI insights
            <UnreadBadge count={aiAlerts.filter(a => !a.read && shouldShowNotification(a)).length} placement="inline" />
          </TabsTrigger>
          <TabsTrigger value="system" className="flex-1 min-h-[40px] lg:min-h-0">
            System
            <UnreadBadge count={systemNotifications.filter(n => !n.read && shouldShowNotification(n)).length} placement="inline" />
          </TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="flex-1 mt-0">
          <ScrollArea className="h-[400px] md:h-[500px]">
            {renderNotificationContent(allNotifications)}
          </ScrollArea>
        </TabsContent>

        <TabsContent value="ai" className="flex-1 mt-0">
          <ScrollArea className="h-[400px] md:h-[500px]">
            {renderNotificationContent(aiAlerts)}
          </ScrollArea>
        </TabsContent>

        <TabsContent value="system" className="flex-1 mt-0">
          <ScrollArea className="h-[400px] md:h-[500px]">
            {renderNotificationContent(systemNotifications)}
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </div>
  );

  // "Clear all" deletes every stored notification (useNotifications.clearAll) and only hides the AI insights,
  // so it asks first and says which.
  const clearConfirm = (
    <AlertDialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Clear all notifications?</AlertDialogTitle>
          <AlertDialogDescription>
            {clearAllDescription({
              stored: systemNotifications.length,
              storedUnread: systemNotifications.filter((n) => !n.read).length,
              insights: aiAlerts.filter(shouldShowNotification).length,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={clearAll}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            Clear all
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  const triggerButton = (
    <Button
      variant="ghost"
      size="icon"
      className="relative"
      aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
    >
      <Bell className="h-5 w-5" />
      <UnreadBadge count={unreadCount} tone={criticalCount > 0 ? 'destructive' : 'primary'} />
    </Button>
  );

  if (isMobile) {
    return (
      <>
        <Drawer open={open} onOpenChange={setOpen}>
          <DrawerTrigger asChild>
            {triggerButton}
          </DrawerTrigger>
          <DrawerContent className="max-h-[85vh]">
            {/* The panel has its own "Notifications" heading; this title is for assistive tech only. */}
            <DrawerHeader className="sr-only">
              <DrawerTitle>Notifications</DrawerTitle>
            </DrawerHeader>
            {contentComponent}
          </DrawerContent>
        </Drawer>
        <NotificationPreferences open={prefsOpen} onOpenChange={setPrefsOpen} />
        {clearConfirm}
      </>
    );
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          {triggerButton}
        </PopoverTrigger>
        <PopoverContent
          className="w-[480px] p-0"
          align="end"
          // The confirm step opens over the panel; moving focus into it must not close the panel behind it.
          onFocusOutside={(e) => {
            if (confirmClearOpen) e.preventDefault();
          }}
        >
          {contentComponent}
        </PopoverContent>
      </Popover>
      <NotificationPreferences open={prefsOpen} onOpenChange={setPrefsOpen} />
      {clearConfirm}
    </>
  );
};
