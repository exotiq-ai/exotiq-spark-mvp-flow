import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useUserRole } from "@/hooks/useUserRole";
import { useProfile } from "@/hooks/useProfile";
import { useRariInsightsCount } from "@/hooks/useRariInsightsCount";
import { 
  Home,
  Brain,
  Calendar,
  BarChart3,
  TrendingUp,
  Shield,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Settings,
  Sparkles,
  Activity,
  MessageSquare,
  Car,
  DollarSign,
  Users,
  Wrench
} from "lucide-react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";
import { featureFlags } from "@/lib/featureFlags";
import { useIsTablet } from "@/hooks/use-mobile";
import { sidebarLayout } from "@/lib/sidebarLayout";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import { trapTabKey } from "@/lib/focusTrap";
import { scrollEdges } from "@/lib/moduleTabParam";

interface DashboardSidebarEnhancedProps {
  activeModule: string;
  onModuleChange: (moduleId: string) => void;
  onOpenRari?: () => void;
  isSuperAdmin?: boolean;
}

interface NavGroup {
  id: string;
  name: string;
  items: NavItem[];
}

interface NavItem {
  id: string;
  name: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  minRole?: 'admin' | 'manager' | 'operator' | 'viewer';
}

// Role display mapping
const roleDisplayNames: Record<string, string> = {
  owner: 'Owner',
  admin: 'Administrator',
  manager: 'Manager',
  operator: 'Operator',
  viewer: 'Viewer',
};

// User Profile Section Component
const UserProfileSection = ({ collapsed }: { collapsed: boolean }) => {
  const { profile, displayName } = useProfile();
  const { role, loading } = useUserRole();
  
  // No label for a role this list does not know: better no badge than an empty pill.
  const roleLabel = role ? roleDisplayNames[role] : undefined;
  const initials = displayName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  
  return (
    <div className="p-3 border-t border-sidebar-border">
      {/* Not a control: it had a hover fill and a pointer cursor but did nothing when pressed. */}
      <div className={cn(
        "flex items-center rounded-xl p-2.5",
        collapsed ? "justify-center" : "space-x-3"
      )}>
        <Avatar className="w-8 h-8 flex-shrink-0">
          <AvatarImage src={profile?.avatar_url || undefined} />
          <AvatarFallback className="bg-primary text-primary-foreground text-xs">
            {initials}
          </AvatarFallback>
        </Avatar>
        
        {!collapsed && (
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{displayName}</p>
            <div className="flex items-center gap-1.5">
              {loading ? (
                <span className="text-xs text-muted-foreground">Loading...</span>
              ) : roleLabel ? (
                <Badge variant="neutral" className="text-xs font-medium px-1.5 py-0">
                  {roleLabel}
                </Badge>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// Rari Quick Access Section
const RariQuickAccess = ({ 
  collapsed, 
  onClick 
}: { 
  collapsed: boolean; 
  onClick?: () => void;
}) => {
  const { count: unreadCount, urgentCount, highCount } = useRariInsightsCount();
  const totalBadge = urgentCount > 0 ? urgentCount : (highCount > 0 ? highCount : unreadCount);
  
  // The count keeps its meaning: red for urgent, amber for high, Gulf Blue for the rest.
  const getBadgeClasses = () => {
    if (urgentCount > 0) {
      return "bg-destructive text-destructive-foreground";
    }
    if (highCount > 0) {
      return "bg-warning text-warning-foreground";
    }
    return "bg-primary text-primary-foreground";
  };

  // A neutral surface with the orange sparkle (orange marks Rari / AI). No gradient, no glow.
  return (
    <div className="px-3 py-2">
      <button
        type="button"
        onClick={onClick}
        data-testid="sidebar-rari-trigger"
        className={cn(
          "w-full flex items-center rounded-xl transition-colors relative",
          "bg-card border border-border hover:bg-muted",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          collapsed ? "justify-center p-3" : "justify-start p-3 space-x-3"
        )}
        title={collapsed ? "Ask Rari AI" : undefined}
        aria-label={totalBadge > 0 ? `Ask Rari, ${totalBadge} new insights` : "Ask Rari"}
      >
        {/* Alone (collapsed) the sparkle is the whole control, so it takes the darker orange. */}
        <Sparkles
          className={cn("h-4 w-4 flex-shrink-0", collapsed ? "text-accent-text" : "text-accent")}
          aria-hidden="true"
        />
        
        {!collapsed && (
          <div className="flex-1 text-left">
            <p className="text-sm font-semibold text-foreground">Ask Rari</p>
            <p className="text-xs text-muted-foreground">Voice assistant</p>
          </div>
        )}
        
        {/* Badge */}
        {totalBadge > 0 && (
          <span className={cn(
            "absolute text-xs leading-none font-bold min-w-[18px] h-[18px] rounded-full flex items-center justify-center px-1",
            collapsed ? "-top-1 -right-1" : "top-2 right-2",
            getBadgeClasses()
          )}>
            {totalBadge > 9 ? '9+' : totalBadge}
          </span>
        )}
      </button>
    </div>
  );
};

export const DashboardSidebarEnhanced = ({ 
  activeModule, 
  onModuleChange,
  onOpenRari,
  isSuperAdmin = false
}: DashboardSidebarEnhancedProps) => {
  // The saved choice (null = never chosen) is a desktop setting. On a tablet the rail is always
  // 72 px in the flow, and opening it is a passing state that lays the sidebar over the page
  // (see src/lib/sidebarLayout.ts).
  const [savedCollapsed, setSavedCollapsed] = useLocalStorage<boolean | null>("sidebarCollapsed", null);
  const isTablet = useIsTablet();
  const [tabletOpen, setTabletOpen] = useState(false);
  const { collapsed, overlay } = sidebarLayout({ saved: savedCollapsed, isTablet, tabletOpen });

  // The width animates only for the moment after the user presses Collapse / Expand. It is never on
  // at first render or when the window crosses a breakpoint: there the labels vanish at once, and a
  // 300 ms width change showed a wide rail of bunched icons.
  const [animateWidth, setAnimateWidth] = useState(false);
  useEffect(() => {
    if (!animateWidth) return;
    const timer = window.setTimeout(() => setAnimateWidth(false), 350);
    return () => window.clearTimeout(timer);
  }, [animateWidth, collapsed]);

  // Leaving tablet width closes the overlay; Escape closes it too.
  useEffect(() => {
    if (!isTablet) setTabletOpen(false);
  }, [isTablet]);
  // While the overlay is up it behaves as a dialog: Escape closes it, Tab stays inside it, the page
  // behind does not scroll, and closing it puts focus back on the toggle.
  const asideRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!overlay) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTabletOpen(false);
        return;
      }
      if (asideRef.current) trapTabKey(asideRef.current, e);
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      const aside = asideRef.current;
      const active = document.activeElement;
      if (aside && active && aside.contains(active)) toggleRef.current?.focus();
    };
  }, [overlay]);

  const toggleSidebar = () => {
    if (isTablet) {
      setTabletOpen((open) => !open);
      return;
    }
    setAnimateWidth(true);
    setSavedCollapsed(!collapsed);
  };
  const closeOverlay = () => setTabletOpen(false);
  const [expandedGroups, setExpandedGroups] = useLocalStorage<string[]>("sidebarExpandedGroups", ["operations", "intelligence"]);
  const { hasRoleOrHigher, isReadOnly, loading: roleLoading } = useUserRole();

  // Role hierarchy for filtering
  const roleHierarchy: Record<string, number> = {
    admin: 4,
    manager: 3,
    operator: 2,
    viewer: 1,
  };

  const allNavGroups: NavGroup[] = [
    {
      id: "operations",
      name: "Operations",
      items: [
        { id: "dashboard", name: "Dashboard", icon: Home },
        { id: "book", name: "Bookings", icon: Calendar, minRole: 'operator' },
        { id: "customers", name: "Customers", icon: Users, minRole: 'operator' },
        { id: "fleet", name: "Fleet", icon: Car, minRole: 'operator' },
        { id: "pulse", name: "Pulse", icon: BarChart3, minRole: 'operator' },
      ]
    },
    {
      id: "intelligence",
      name: "Intelligence",
      items: [
        { id: "motoriq", name: "MotorIQ", icon: TrendingUp, minRole: 'manager' },
        { id: "core", name: "FleetCopilot™", icon: Brain, minRole: 'operator' },
        { id: "vault", name: "Vault", icon: Shield, minRole: 'operator' },
        ...(featureFlags.margin ? [{ id: "margin", name: "Margin", icon: DollarSign, minRole: 'manager' as const }] : []),
      ]
    },
    {
      id: "team",
      name: "Team",
      items: [
        { id: "team-hub", name: "Team Hub", icon: Activity, minRole: 'manager' },
        { id: "messages", name: "Messages", icon: MessageSquare, minRole: 'operator' },
      ]
    },
    {
      id: "management",
      name: "Management",
      items: [
        { id: "settings", name: "Settings", icon: Settings, minRole: 'manager' },
        // Its own mark: in the 72 px rail, with no labels, two shields could not be told apart (Vault).
        ...(isSuperAdmin ? [{ id: "super-admin", name: "Super Admin", icon: Wrench }] : []),
      ]
    }
  ];

  // Filter nav items based on user role
  const navGroups = allNavGroups.map(group => ({
    ...group,
    items: group.items.filter(item => {
      if (!item.minRole) return true; // No restriction
      return hasRoleOrHigher(item.minRole);
    })
  })).filter(group => group.items.length > 0); // Remove empty groups

  const toggleGroup = (groupId: string) => {
    setExpandedGroups(prev => 
      prev.includes(groupId) 
        ? prev.filter(id => id !== groupId)
        : [...prev, groupId]
    );
  };

  const isGroupExpanded = (groupId: string) => expandedGroups.includes(groupId);

  // "More below" cue for the nav: measured on scroll and whenever the nav or a group changes size (the window
  // height, a group opening or closing, the rail collapsing).
  const navRef = useRef<HTMLElement>(null);
  const [navHasMore, setNavHasMore] = useState(false);
  const measureNavMore = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    const { end } = scrollEdges({ scrollLeft: el.scrollTop, scrollWidth: el.scrollHeight, clientWidth: el.clientHeight });
    setNavHasMore((prev) => (prev === end ? prev : end));
  }, []);
  useEffect(() => {
    const el = navRef.current;
    measureNavMore();
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measureNavMore);
    ro.observe(el);
    Array.from(el.children).forEach((child) => ro.observe(child));
    return () => ro.disconnect();
  }, [measureNavMore, collapsed, navGroups.length]);

  const renderItems = (items: NavItem[]) =>
    items.map((item) => {
      const isActive = activeModule === item.id || 
        (item.id === "motoriq" && activeModule === "optimize");
      
      // A real link, so a page can be opened in a new tab and is announced as
      // the current page. A plain click still goes through onModuleChange.
      const href = item.id === "super-admin" ? "/super-admin" : moduleIdToPath(item.id);

      return (
        <a
          key={item.id}
          href={href}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            closeOverlay();
            onModuleChange(item.id);
          }}
          aria-current={isActive ? "page" : undefined}
          aria-label={collapsed ? item.name : undefined}
          data-tour={`nav-${item.id}`}
          data-testid={`sidebar-nav-${item.id}`}
          className={cn(
            "w-full flex items-center rounded-lg transition-colors group relative",
            "min-h-[40px]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            collapsed ? "justify-center p-2.5" : "justify-start p-2.5 pl-6 space-x-3",
            // The page you are on: a Gulf Blue tint with Gulf Blue words. No bar
            // down the side and no solid block.
            isActive 
              ? "bg-primary/10 text-primary-text" 
              : "hover:bg-muted text-muted-foreground hover:text-foreground"
          )}
          title={collapsed ? item.name : undefined}
        >
          <item.icon className={cn(
            "h-4 w-4 transition-colors flex-shrink-0",
            isActive ? "text-primary-text" : "text-muted-foreground group-hover:text-foreground"
          )} />
          
          {!collapsed && (
            <span className="text-sm font-medium">
              {item.name}
            </span>
          )}
        </a>
      );
    });

  return (
    <>
    {/* Tablet, opened: a scrim over the page (pressing it closes the sidebar), and a spacer that
        keeps the rail's 72 px in the flow so the page underneath does not move. */}
    {overlay && (
      <>
        <div
          className="fixed inset-0 z-[55] hidden bg-foreground/40 md:block"
          data-testid="sidebar-scrim"
          aria-hidden="true"
          onClick={closeOverlay}
        />
        <div className="hidden w-[72px] shrink-0 md:block" aria-hidden="true" />
      </>
    )}
    <aside 
      ref={asideRef}
      data-overlay={overlay ? "true" : undefined}
      role={overlay ? "dialog" : undefined}
      aria-modal={overlay ? true : undefined}
      aria-label={overlay ? "Main menu" : undefined}
      className={cn(
        "hidden md:flex flex-col h-screen bg-card dark:bg-background border-r border-sidebar-border top-0",
        overlay ? "fixed left-0 z-[60] w-[240px] shadow-xl" : "sticky",
        !overlay && (collapsed ? "w-[72px]" : "w-[240px]"),
        animateWidth && "transition-[width] duration-300"
      )}
    >
      {/* Logo Section. The exotiq mark only: the team's own logo is in the header beside it
          (both used to show both). Collapsed, the emblem alone; a wide team wordmark squeezed
          into 36 px was unreadable. Same height as the header, so the two bottom rules meet. */}
      <div className="h-16 px-4 flex items-center justify-center border-b border-sidebar-border">
        {collapsed ? <Logo size="md" iconOnly /> : <Logo size="lg" className="h-10" />}
      </div>

      {/* Navigation Groups. On a short window (768-820 px tall) the last group is below the fold, so the nav
          shows the scrolling tab row's 20 px end fade while there is more below. */}
      <div className="relative flex min-h-0 flex-1 flex-col">
      <nav
        ref={navRef}
        onScroll={measureNavMore}
        className="flex-1 p-3 space-y-2 overflow-y-auto"
        aria-label="Main"
      >
        {navGroups.map((group) => {
          const isExpanded = isGroupExpanded(group.id);
          const hasActiveItem = group.items.some(
            item => activeModule === item.id || (item.id === "motoriq" && activeModule === "optimize")
          );

          return (
            <div key={group.id} className="space-y-1">
              {/* Group Header - Only show when not collapsed */}
              {!collapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={isExpanded}
                  className={cn(
                    // 40 px until lg: the open tablet sidebar is used by touch.
                    "w-full flex items-center justify-between px-3 py-2 min-h-10 lg:min-h-0 text-xs font-medium rounded-lg transition-colors",
                    "hover:bg-muted",
                    hasActiveItem ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <span>{group.name}</span>
                  <motion.div
                    animate={{ rotate: isExpanded ? 180 : 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <ChevronDown className="h-3 w-3" />
                  </motion.div>
                </button>
              )}

              {/* Group items. In the 72 px rail every group is drawn whole, in a plain block, with no
                  height or opacity animation: a group's animated box could be left a few px tall
                  (its exit cut short when the tablet overlay closed, or "auto" measured mid-change),
                  and its 40 px links then painted over the next group's. The open/close animation
                  is kept for the full sidebar only, clipped so a short box can never spill. */}
              {collapsed ? (
                <div className="space-y-0.5" data-testid={`sidebar-group-${group.id}`}>
                  {renderItems(group.items)}
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      key="items"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="space-y-0.5 overflow-hidden"
                      data-testid={`sidebar-group-${group.id}`}
                    >
                      {renderItems(group.items)}
                    </motion.div>
                  )}
                </AnimatePresence>
              )}
            </div>
          );
        })}
      </nav>
      {navHasMore && (
        <span
          aria-hidden="true"
          data-testid="sidebar-nav-fade-end"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-background to-transparent"
        />
      )}
      {/* The fade alone is no cue when the cut falls on the gap between groups (1024x768, 1280x800), so a small
          chevron sits on the nav's bottom edge while there is more below. Placed over the nav, not in the flow:
          nothing moves. Out of the Tab order (the links below are reached by Tab); a click scrolls the nav. */}
      {navHasMore && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Scroll the menu down"
          title="More below"
          onClick={() => {
            const el = navRef.current;
            if (!el) return;
            const top = Math.max(40, el.clientHeight - 80);
            if (typeof el.scrollBy === "function") el.scrollBy({ top, behavior: "smooth" });
            else el.scrollTop += top;
          }}
          className="absolute bottom-1 left-1/2 -translate-x-1/2 flex h-5 w-8 items-center justify-center rounded-full border border-sidebar-border bg-background text-muted-foreground shadow-sm transition-colors hover:text-foreground"
        >
          <ChevronDown className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
      </div>

      {/* Rari Quick Access - Above User Profile */}
      <RariQuickAccess
        collapsed={collapsed}
        onClick={() => {
          closeOverlay();
          onOpenRari?.();
        }}
      />

      {/* User Profile Section */}
      <UserProfileSection collapsed={collapsed} />

      {/* Collapse Toggle */}
      <div className="p-3 border-t border-sidebar-border">
        <Button
          ref={toggleRef}
          variant="ghost"
          size="sm"
          onClick={toggleSidebar}
          aria-label={collapsed ? "Expand sidebar" : overlay ? "Close menu" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : overlay ? "Close menu" : "Collapse sidebar"}
          className={cn(
            // 40 px until lg: a 768 px tablet is a touch device.
            "w-full flex items-center justify-center h-10 lg:h-9",
            collapsed ? "px-2" : "px-3"
          )}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          ) : (
            <>
              <ChevronLeft className="h-4 w-4 mr-2" aria-hidden="true" />
              {/* Over the page on a tablet this closes the menu, so it says so. */}
              <span className="text-xs">{overlay ? "Close menu" : "Collapse"}</span>
            </>
          )}
        </Button>
      </div>
    </aside>
    </>
  );
};
