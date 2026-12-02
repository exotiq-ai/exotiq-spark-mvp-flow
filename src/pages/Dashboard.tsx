import { useState, useEffect, useRef, Suspense } from "react";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import { useProfile } from "@/hooks/useProfile";
import { useSearchParams, useLocation, useNavigate } from "react-router-dom";
import { pathToModuleId, moduleIdToPath, moduleRouteAction, MODULE_TITLES, moduleLabel } from "@/lib/moduleRoutes";
import { OPEN_TEAM_CHAT_EVENT } from "@/lib/shellEvents";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Logo } from "@/components/ui/logo";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { SupportSessionBanner } from "@/components/dashboard/SupportSessionBanner";

import { SkipNavigation } from "@/components/common/SkipNavigation";
import { SEOHead } from "@/components/common/SEOHead";
import {
  SkeletonBanner, SkeletonStatsRow, SkeletonModuleNav, SkeletonQuickActions,
  SkeletonScheduleItem, SkeletonVehicleCard, SkeletonSection, SkeletonAIInsight,
  SkeletonDocumentRow
} from "@/components/ui/skeleton-specialized";
import { UnifiedNotificationCenter } from "@/components/common/UnifiedNotificationCenter";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import { DelayedFallback } from "@/components/common/DelayedFallback";
import { LocationContextBanner } from "@/components/common/LocationBadge";
import { PaymentDueBanner } from "@/components/dashboard/PaymentDueBanner";
import { ComplianceBanner } from "@/components/compliance/ComplianceBanner";
import { InteractiveModuleTour } from "@/components/onboarding/InteractiveModuleTour";
import { AutomatedDemoTour } from "@/components/onboarding/AutomatedDemoTour";
import { PostTourChoiceModal } from "@/components/onboarding/PostTourChoiceModal";
import { TourDataProvider, useTourData } from "@/contexts/TourDataContext";
import { useAnalytics } from "@/lib/analytics";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useUserRole } from "@/hooks/useUserRole";
import { useRariSidebar } from "@/hooks/useRariSidebar";
import { performance } from "@/lib/performance";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import {
  Calendar, 
  Car,
  Users,
  BarChart3,
  Home,
  Eye,
  MessageSquare,
  type LucideIcon
} from "lucide-react";
// Lazy-loaded dashboard modules for code splitting
const MotorIQEnhanced = lazyWithRetry(() => import('@/components/dashboard/MotorIQEnhanced'));
const PulseEnhanced = lazyWithRetry(() => import('@/components/dashboard/PulseEnhanced'));
const BookEnhanced = lazyWithRetry(() => import('@/components/dashboard/BookEnhanced'));
const VaultEnhanced = lazyWithRetry(() => import('@/components/dashboard/VaultEnhanced'));
const CoreEnhanced = lazyWithRetry(() => import('@/components/dashboard/CoreEnhanced'));
const FleetPageEnhanced = lazyWithRetry(() => import('@/components/fleet/FleetPageEnhanced'));
const DashboardOverviewEnhanced = lazyWithRetry(() => import('@/components/dashboard/DashboardOverviewEnhanced'));
const SettingsLayout = lazyWithRetry(() => import('@/components/dashboard/settings/SettingsLayout'));
const TeamHub = lazyWithRetry(() => import('@/components/dashboard/TeamHub'));
const TeamMessaging = lazyWithRetry(() => import('@/components/messaging/TeamMessaging'));
const MarginEnhanced = lazyWithRetry(() => import('@/components/dashboard/MarginEnhanced'));
const CRMSection = lazyWithRetry(() => import('@/components/dashboard/CRMSection').then(m => ({ default: m.CRMSection })));

import { DashboardSidebarEnhanced } from "@/components/dashboard/DashboardSidebarEnhanced";
import { KeyboardShortcutsHelp } from "@/components/common/KeyboardShortcutsHelp";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { MobileMoreMenu } from "@/components/mobile/MobileMoreMenu";
import { FloatingActionMenu } from "@/components/mobile/FloatingActionMenu";
import { activePhoneTab, phoneNavTabs, showPhoneFab, type PhoneTabId } from "@/lib/phoneNav";
import { useTeamMessaging } from "@/hooks/useTeamMessaging";
import { useTeam } from "@/contexts/TeamContext";
import { useAuth } from "@/contexts/AuthContext";
import { RariSidebar } from "@/components/rari/RariSidebar";
import { AddLocationDialog } from "@/components/dialogs/AddLocationDialog";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { TrialBanner } from "@/components/trial/TrialBanner";

// Icons for the phone bottom bar; the sidebar's icons for the same pages.
const PHONE_TAB_ICONS: Record<PhoneTabId, LucideIcon> = {
  dashboard: Home,
  book: Calendar,
  fleet: Car,
};

// Tabs plus "More": the bar always fills its width, also when a role gets fewer tabs.
const PHONE_BAR_COLUMNS: Record<number, string> = {
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
};

const DashboardInner = () => {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const nav = useNavigate();
  const activeModule = pathToModuleId(location.pathname);
  const [, setStoredModule] = useLocalStorage("activeModule", "dashboard");
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMinimized, setChatMinimized] = useState(false);
  const [mobileAddLocationOpen, setMobileAddLocationOpen] = useState(false);
  const rariSidebar = useRariSidebar();
  const { showPostTourModal, setShowPostTourModal } = useTourData();
  const { displayName } = useProfile();
  const { user } = useAuth();
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  // Sync localStorage for backwards compat (tours read it)
  useEffect(() => {
    setStoredModule(activeModule);
  }, [activeModule]);

  // Addresses with no page of their own. /dashboard/messages (a bookmark, a link from search) opens
  // the chat panel; an unknown address goes to the dashboard instead of drawing it under a wrong name.
  useEffect(() => {
    const action = moduleRouteAction(activeModule);
    if (action.openChat) {
      setChatOpen(true);
      setChatMinimized(false);
    }
    if (action.redirectTo) {
      nav({ pathname: action.redirectTo, search: location.search }, { replace: true });
    }
  }, [activeModule, location.search, nav]);

  // Search and the phone menu ask for team chat with an event, so it opens over the current page.
  useEffect(() => {
    const openChat = () => {
      setChatOpen(true);
      setChatMinimized(false);
    };
    window.addEventListener(OPEN_TEAM_CHAT_EVENT, openChat);
    return () => window.removeEventListener(OPEN_TEAM_CHAT_EVENT, openChat);
  }, []);
  
  // Keyboard shortcuts with Rari toggle
  useKeyboardShortcuts({ onToggleRari: rariSidebar.toggle });
  const { track, page } = useAnalytics();
  const { isReadOnly, hasRoleOrHigher, loading: roleLoading } = useUserRole();
  const { conversations } = useTeamMessaging();
  const { refreshTeam } = useTeam();
  const containerRef = useRef<HTMLDivElement>(null);

  // Backwards compat: redirect legacy ?module= URLs to path-based
  useEffect(() => {
    const moduleFromUrl = searchParams.get('module');
    if (moduleFromUrl) {
      const newPath = moduleIdToPath(moduleFromUrl);
      // Preserve other query params (bookingId, customerId, etc.)
      const params = new URLSearchParams(searchParams);
      params.delete('module');
      const qs = params.toString();
      nav(qs ? `${newPath}?${qs}` : newPath, { replace: true });
    }
  }, [searchParams, nav]);

  // Stripe Checkout return handler for operator-initiated booking payments
  // (create-payment-checkout redirects to /dashboard?payment=success|cancelled).
  useEffect(() => {
    const payment = searchParams.get('payment');
    if (payment !== 'success' && payment !== 'cancelled') return;

    if (payment === 'success') {
      toast.success("Payment received", {
        description: "It will appear on the booking's payment record within a few seconds.",
      });
    } else {
      toast.info("Payment cancelled", { description: "No charge was made." });
    }

    const next = new URLSearchParams(searchParams);
    next.delete('payment');
    next.delete('booking_id');
    next.delete('session_id');
    const qs = next.toString();
    nav(`/dashboard${qs ? `?${qs}` : ''}`, { replace: true });
  }, [searchParams, nav]);


  // Stripe Connect onboarding return handler — Stripe redirects tenants back
  // to /dashboard?stripe_onboard=complete or ?stripe_refresh=true after the
  // hosted flow. Webhooks normally fire within seconds, so we poll briefly to
  // surface the activated state without making the user hunt for "Refresh".
  useEffect(() => {
    const stripeOnboard = searchParams.get('stripe_onboard');
    const stripeRefresh = searchParams.get('stripe_refresh');
    if (!stripeOnboard && !stripeRefresh) return;

    let cancelled = false;
    (async () => {
      if (stripeOnboard === 'complete') {
        toast.success("Connecting your Stripe account", {
          description: "Stripe is verifying your details. This usually takes under a minute.",
        });
      } else if (stripeRefresh === 'true') {
        toast.info("Resume Stripe setup", {
          description: "Pick up where you left off in Settings → Payments.",
        });
      }

      // Strip the params and route to the Payments tab so the badge is visible.
      nav('/dashboard/settings?tab=payments', { replace: true });

      // Poll Stripe directly (not just the cached team row) for up to 60s so
      // activation shows up even if the account.updated webhook is delayed.
      for (let i = 0; i < 12 && !cancelled; i++) {
        try {
          const { data } = await supabase.functions.invoke('stripe-connect-status', {});
          if (data?.status === 'active') {
            await refreshTeam();
            break;
          }
        } catch { /* keep polling */ }
        await refreshTeam();
        await new Promise((r) => setTimeout(r, 5000));
      }

    })();

    return () => {
      cancelled = true;
    };
    // Only run once on mount when params are present; refreshTeam ref is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  // User ID for the welcome video. Taken from auth context: a getUser() call
  // here was a server round trip that held the auth lock and delayed the
  // dashboard's other queries.
  const userId = user?.id ?? null;

  useEffect(() => {
    let cancelled = false;
    if (!user?.id) {
      setIsSuperAdmin(false);
      return;
    }

    supabase.rpc('is_super_admin', { check_user_id: user.id }).then(({ data }) => {
      if (!cancelled) setIsSuperAdmin(data === true);
    });

    return () => {
      cancelled = true;
    };
  }, [user?.id]);




  // Calculate total unread messages
  const totalUnread = conversations.reduce((acc, c) => acc + (c.unread_count || 0), 0);

  // Legacy ?module= redirect is handled above

  useEffect(() => {
    performance.mark('dashboard-load-start');
    page('/dashboard');
    
    return () => {
      performance.mark('dashboard-load-end');
      performance.measure('dashboard-load-time', 'dashboard-load-start', 'dashboard-load-end');
    };
  }, [page]);

  // Handle module change - special case for messages opens chat instead
  const handleModuleChange = (moduleId: string) => {
    if (moduleId === 'super-admin') {
      nav('/super-admin');
      return;
    }

    if (moduleId === 'messages') {
      setChatOpen(true);
      setChatMinimized(false);
      return;
    }

    track('module_switch', { from: activeModule, to: moduleId });
    nav(moduleIdToPath(moduleId));

    // Scroll to top of page smoothly
    window.scrollTo({ top: 0, behavior: 'smooth' });
    containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };


  // Starts a new booking from any page: Bookings opens its "new booking" dialog for ?action=new.
  const startNewBooking = () => {
    track('fab_new_booking_direct', { from_module: activeModule });
    nav(moduleIdToPath('book', { action: 'new' }));
  };

  // Phone "+" menu, filtered by role. "New Booking" used to only switch to the Bookings page;
  // it now opens the new-booking dialog, as its label says.
  const allFabActions = [
    {
      id: "new-booking",
      label: "New Booking",
      icon: <Calendar className="h-4 w-4" />,
      onClick: startNewBooking,
      color: "bg-primary text-primary-foreground",
      minRole: 'operator' as const,
    },
    {
      id: "insights",
      label: "View Insights",
      icon: <BarChart3 className="h-4 w-4" />,
      onClick: () => handleModuleChange("pulse"),
      color: "bg-accent text-accent-foreground",
      minRole: 'operator' as const,
    },
  ];

  const fabActions = allFabActions.filter(action => 
    !action.minRole || hasRoleOrHigher(action.minRole)
  );

  // Phone bottom bar: Home / Bookings / Fleet, then More. Which tabs this role gets and which
  // one is lit are decided in phoneNav.ts.
  const phoneTabs = phoneNavTabs(hasRoleOrHigher, { roleLoading });
  const activePhoneTabId = activePhoneTab(activeModule, phoneTabs);

  const getModuleSkeleton = (moduleId: string) => {
    switch (moduleId) {
      case "dashboard":
        return (
          <div className="space-y-4 p-4">
            <SkeletonBanner />
            <SkeletonStatsRow count={4} />
            <SkeletonModuleNav count={4} />
          </div>
        );
      case "book":
        return (
          <div className="space-y-4 p-4">
            <SkeletonQuickActions count={4} />
            <SkeletonScheduleItem />
            <SkeletonScheduleItem />
            <SkeletonScheduleItem />
          </div>
        );
      case "fleet":
        return (
          <div className="space-y-4 p-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1,2,3,4].map(i => <SkeletonVehicleCard key={i} />)}
            </div>
          </div>
        );
      case "pulse":
        return (
          <div className="space-y-4 p-4">
            <SkeletonStatsRow count={4} />
            <SkeletonSection contentHeight={280} />
          </div>
        );
      case "motoriq":
      case "optimize":
        return (
          <div className="space-y-4 p-4">
            <SkeletonAIInsight />
            <SkeletonStatsRow count={3} />
          </div>
        );
      case "vault":
        return (
          <div className="space-y-4 p-4">
            <SkeletonQuickActions count={3} />
            <SkeletonDocumentRow />
            <SkeletonDocumentRow />
            <SkeletonDocumentRow />
          </div>
        );
      case "core":
        return (
          <div className="space-y-4 p-4">
            <SkeletonAIInsight />
          </div>
        );
      default:
        return (
          <div className="space-y-4 p-4 animate-pulse">
            <div className="h-8 bg-muted rounded w-1/3" />
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[1,2,3,4].map(i => <div key={i} className="h-24 bg-muted rounded-lg" />)}
            </div>
            <div className="h-64 bg-muted rounded-lg" />
          </div>
        );
    }
  };

  const renderModuleContent = () => {
    let content;
    switch (activeModule) {
      case "motoriq":
      case "optimize":
        content = <MotorIQEnhanced />;
        break;
      case "pulse":
        content = <PulseEnhanced />;
        break;
      case "book":
        content = <BookEnhanced />;
        break;
      case "vault":
        content = <VaultEnhanced />;
        break;
      case "core":
        content = <CoreEnhanced />;
        break;
      case "fleet":
        content = <FleetPageEnhanced />;
        break;
      case "margin":
        content = <MarginEnhanced />;
        break;
      case "customers":
        content = <CRMSection />;
        break;
      case "settings":
        content = <SettingsLayout />;
        break;
      case "team-hub":
      case "activity": // Redirect legacy route
        content = <TeamHub />;
        break;
      default:
        content = <DashboardOverviewEnhanced onModuleClick={handleModuleChange} />;
    }

    return (
      <Suspense fallback={<DelayedFallback>{getModuleSkeleton(activeModule)}</DelayedFallback>}>
        <div key={activeModule} className="animate-fade-in-up">
          {content}
        </div>
      </Suspense>
    );
  };


  return (
    <div className="min-h-screen bg-background mobile-friendly flex">
      <KeyboardShortcutsHelp />
      
      {/* Interactive Module Tour */}
      <InteractiveModuleTour onModuleChange={handleModuleChange} />
      
      {/* Rari-narrated Automated Demo Tour */}
      <AutomatedDemoTour onModuleChange={handleModuleChange} />
      
      {/* Post-tour choice modal */}
      <PostTourChoiceModal
        open={showPostTourModal}
        onAddVehicle={() => {
          setShowPostTourModal(false);
          handleModuleChange('dashboard');
          // Dispatch event to open add vehicle dialog in dashboard
          setTimeout(() => window.dispatchEvent(new Event('open-add-vehicle')), 300);
        }}
        onImportFleet={() => {
          setShowPostTourModal(false);
          handleModuleChange('dashboard');
          setTimeout(() => window.dispatchEvent(new Event('open-import-wizard')), 300);
        }}
        onExplore={() => {
          setShowPostTourModal(false);
          handleModuleChange('dashboard');
        }}
      />
      <SEOHead
        title={MODULE_TITLES[activeModule] ? MODULE_TITLES[activeModule].replace(' | Exotiq.ai', '') : 'Dashboard'}
        description="Manage your luxury fleet with comprehensive analytics, AI-powered insights, and real-time monitoring."
        noIndex={true}
      />
      <SkipNavigation />
      
      {/* View Only Badge for Viewers */}
      {isReadOnly && !roleLoading && (
        <div className="fixed top-4 right-4 z-50 md:top-20">
          <Badge variant="secondary" className="flex items-center gap-1.5 px-3 py-1.5 shadow-lg">
            <Eye className="h-3.5 w-3.5" />
            View Only Mode
          </Badge>
        </div>
      )}
      
      {/* Desktop Sidebar - Enhanced with grouped navigation */}
      <DashboardSidebarEnhanced 
        activeModule={activeModule}
        onModuleChange={handleModuleChange}
        onOpenRari={rariSidebar.open}
        isSuperAdmin={isSuperAdmin}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Support session banner (super admin working inside a customer account) */}
        <SupportSessionBanner />
        {/* Trial status banner (hidden for grandfathered teams and paid subscribers) */}
        <TrialBanner />

        {/* Desktop Header */}
        <div className="hidden md:block">
          <DashboardHeader 
            unreadMessages={totalUnread}
            onOpenChat={() => {
              setChatOpen(true);
              setChatMinimized(false);
            }}
            onOpenRari={(query) => {
              rariSidebar.open();
              // If Rari sidebar supports initial query, pass it here
            }}
          />
        </div>


        {/* Top Navigation - Mobile */}
        <nav className="bg-background border-b border-border sticky top-0 z-40 md:hidden">
        <div className="mobile-padding py-3 sm:py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <Logo size="md" className="h-8 sm:h-10" />
              {activeModule !== "dashboard" && (
                <Badge variant="outline" className="ml-2 sm:ml-4 text-xs sm:text-sm">
                  {moduleLabel(activeModule)}
                </Badge>
              )}
            </div>
            <div className="flex items-center space-x-2 sm:space-x-4">
              <UnifiedNotificationCenter onNavigate={handleModuleChange} />
              <Button 
                variant="ghost" 
                size="sm" 
                className="touch-target relative"
                aria-label={totalUnread > 0 ? `Team messages, ${totalUnread} unread` : 'Team messages'}
                onClick={() => {
                  setChatOpen(true);
                  setChatMinimized(false);
                }}
              >
                <MessageSquare className="h-4 w-4" />
                {totalUnread > 0 && (
                  <span className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground text-[10px] font-bold min-w-[16px] h-4 rounded-full flex items-center justify-center px-1">
                    {totalUnread > 99 ? '99+' : totalUnread}
                  </span>
                )}
              </Button>
              <div className="hidden sm:flex items-center space-x-2">
                <div className="w-8 h-8 bg-gradient-primary rounded-full flex items-center justify-center">
                  <Users className="h-4 w-4 text-primary-foreground" />
                </div>
                <span className="text-sm font-medium">{displayName}</span>
              </div>
            </div>
          </div>
        </div>
      </nav>

        {/* Phone bottom bar: Home / Bookings / Fleet / More. Same names as the sidebar; a tab the
            role cannot open is not drawn (see phoneNav.ts). FleetCopilot lives in More. */}
        <nav className="mobile-nav" aria-label="Primary">
          <div className={cn("grid gap-1 px-2 py-2.5", PHONE_BAR_COLUMNS[phoneTabs.length + 1] ?? "grid-cols-4")}>
            {phoneTabs.map((item) => {
              const Icon = PHONE_TAB_ICONS[item.id];
              const isActive = activePhoneTabId === item.id;
              
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    handleModuleChange(item.id);
                    if (navigator.vibrate) navigator.vibrate(10);
                  }}
                  whileTap={{ scale: 0.92 }}
                  className={cn(
                    "flex flex-col items-center justify-center py-2 px-1 rounded-2xl transition-colors min-h-[56px] min-w-[44px]",
                    isActive 
                      ? "bg-primary text-primary-foreground shadow-sm" 
                      : "text-muted-foreground active:bg-muted/50"
                  )}
                  aria-current={isActive ? "page" : undefined}
                  data-testid={`phone-nav-${item.id}`}
                >
                  <Icon className="h-5 w-5 mb-0.5" strokeWidth={isActive ? 2.5 : 2} aria-hidden="true" />
                  <span className="text-xs font-semibold tracking-tight">{item.label}</span>
                </motion.button>
              );
            })}

            {/* More: every other page, grouped as in the sidebar. Lit when the page on screen is
                not one of the tabs above. */}
            <MobileMoreMenu 
              activeModule={activeModule}
              onModuleChange={handleModuleChange}
              onAddLocation={() => setMobileAddLocationOpen(true)}
              isSuperAdmin={isSuperAdmin}
            />
          </div>
        </nav>

        {/* Phone "+" button. Hidden on Fleet (its header has "Add Vehicle") and in Settings, and
            when the role has no quick actions (a view-only user used to get a button that opened
            an empty menu). On Bookings it stays and starts a booking directly: the page's own
            "New Booking" button is only on the Overview tab. */}
        {showPhoneFab(activeModule) && fabActions.length > 0 && (
          <FloatingActionMenu
            actions={fabActions}
            onMainClick={activeModule === "book" ? startNewBooking : undefined}
          />
        )}

        {/* Main Content */}
        <main
          id="main-content" 
          ref={containerRef}
          className="mobile-padding py-4 sm:py-6 pb-28 md:pb-6 overflow-x-hidden flex-1" 
          tabIndex={-1}
        >
          <div className="max-w-7xl mx-auto mobile-spacing">
            <PaymentDueBanner />
            <ComplianceBanner />
            <LocationContextBanner className="mb-4" />

            {renderModuleContent()}
          </div>
        </main>
      </div>

      {/* Team Messaging - Floating Chat with Error Boundary */}
      <ErrorBoundary fallback={null}>
        <TeamMessaging
          isOpen={chatOpen}
          onClose={() => setChatOpen(false)}
          isMinimized={chatMinimized}
          onToggleMinimize={() => setChatMinimized(!chatMinimized)}
        />
      </ErrorBoundary>

      {/* Rari AI Assistant - Sidebar has Rari button, floating FAB removed on desktop */}
      <ErrorBoundary fallback={null}>
        <RariSidebar
          state={rariSidebar.state}
          isActiveCall={rariSidebar.isActiveCall}
          context={rariSidebar.context}
          contextLabel={rariSidebar.contextLabel}
          contextSummary={rariSidebar.contextSummary}
          recentEntities={rariSidebar.recentEntities}
          unreadCount={rariSidebar.unreadCount}
          urgentCount={rariSidebar.urgentCount}
          highCount={rariSidebar.highCount}
          onOpen={rariSidebar.open}
          onClose={rariSidebar.close}
          onMinimize={rariSidebar.minimize}
          onToggle={rariSidebar.toggle}
          onClearContext={rariSidebar.clearContext}
          onActiveCallChange={rariSidebar.setActiveCall}
        />
      </ErrorBoundary>

      {/* Mobile Add Location Dialog */}
      <AddLocationDialog
        open={mobileAddLocationOpen}
        onOpenChange={setMobileAddLocationOpen}
        onSuccess={async () => {
          setMobileAddLocationOpen(false);
          await refreshTeam();
        }}
      />
    </div>
  );
};

const Dashboard = () => (
  <TourDataProvider>
    <DashboardInner />
  </TourDataProvider>
);

export default Dashboard;