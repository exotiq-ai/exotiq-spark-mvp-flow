import { useState, useMemo, useRef, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useBreakpoint } from "@/hooks/use-mobile";
import { useUserRole } from "@/hooks/useUserRole";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import {
  Settings,
  User,
  Users,
  MapPin,
  Bell,
  CreditCard,
  Puzzle,
  Database,
  Banknote,
  ShieldCheck,
  Globe,
  Store,
} from "lucide-react";

// Settings sections
import { MyAccountSection } from "./MyAccountSection";
import { LocationsSection } from "./LocationsSection";
import { NotificationSettingsSection } from "./NotificationSettingsSection";
import { SubscriptionSection } from "./SubscriptionSection";
import { IntegrationsSection } from "./IntegrationsSection";
import { DataManagementSection } from "./DataManagementSection";
import { PaymentMethodsSection } from "@/components/settings/PaymentMethodsSection";
import { LegalSection } from "./LegalSection";
import { BusinessProfileSection } from "./BusinessProfileSection";
import { MarketplaceSection } from "./MarketplaceSection";

interface SettingsTab {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  requiresAdmin?: boolean;
}

const allSettingsTabs: SettingsTab[] = [
  { id: "account", label: "My Account", icon: User },
  { id: "team", label: "Team", icon: Users },
  { id: "business", label: "Business", icon: Globe, requiresAdmin: true },
  { id: "locations", label: "Locations", icon: MapPin, requiresAdmin: true },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "subscription", label: "Billing", icon: CreditCard },
  { id: "integrations", label: "Integrations", icon: Puzzle },
  { id: "data", label: "Data", icon: Database },
  { id: "payments", label: "Payments", icon: Banknote },
  { id: "marketplace", label: "Marketplace", icon: Store, requiresAdmin: true },
  { id: "legal", label: "Legal", icon: ShieldCheck },
];

// Settings → Team. The team's tools have one home, Team Hub; this section points there instead of drawing a
// second copy of the whole hub inside Settings. `?tab=team` still lands here.
const TeamSection = () => (
  <Card className="p-6 space-y-4">
    <div className="flex items-center gap-2">
      <Users className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
      <h2 className="text-lg font-semibold">Team</h2>
    </div>
    <p className="text-sm text-muted-foreground">
      Members, invitations, groups and the audit log live in Team Hub.
    </p>
    <Button asChild className="w-full sm:w-auto">
      <Link to={moduleIdToPath("team-hub")}>Open Team Hub</Link>
    </Button>
  </Card>
);

interface SettingsNavProps {
  /** `strip`: the sideways-scrolling row used on phone and tablet. `sidebar`: the desktop list. */
  variant: "strip" | "sidebar";
  tabs: SettingsTab[];
  activeTab: string;
  onSelect: (tabId: string) => void;
  /** Roomier pills on tablet. */
  roomy?: boolean;
}

// The one settings navigation (it was written out three times). The active item carries
// aria-current, and in the strip it is brought into view whenever it changes, so a deep link or a
// refresh (?tab=payments) never leaves "you are here" scrolled off-screen.
const SettingsNav = ({ variant, tabs, activeTab, onSelect, roomy = false }: SettingsNavProps) => {
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const hasCentredOnce = useRef(false);
  const [showLeftFade, setShowLeftFade] = useState(false);
  const [showRightFade, setShowRightFade] = useState(true);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setShowLeftFade(el.scrollLeft > 10);
    setShowRightFade(el.scrollLeft < el.scrollWidth - el.clientWidth - 10);
  };

  useEffect(() => {
    if (variant !== "strip") return;
    const container = scrollContainerRef.current;
    const tab = tabRefs.current[activeTab];
    if (container && tab && typeof container.scrollTo === "function") {
      const left =
        tab.getBoundingClientRect().left - container.getBoundingClientRect().left + container.scrollLeft;
      container.scrollTo({
        left: Math.max(0, left - (container.clientWidth - tab.offsetWidth) / 2),
        // Instant on arrival, animated on later changes.
        behavior: hasCentredOnce.current ? "smooth" : "auto",
      });
      hasCentredOnce.current = true;
    }
    handleScroll();
  }, [variant, activeTab, tabs]);

  if (variant === "sidebar") {
    return (
      <nav aria-label="Settings sections" className="space-y-1">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelect(tab.id)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors",
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-muted/50 text-muted-foreground hover:text-foreground",
              )}
            >
              <tab.icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="text-sm font-medium">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    );
  }

  return (
    <div className="relative">
      <div ref={scrollContainerRef} onScroll={handleScroll} className="overflow-x-auto scrollbar-hide">
        <nav
          aria-label="Settings sections"
          className={cn(
            "flex items-center gap-1 bg-muted/40 rounded-xl border border-border/50 min-w-max",
            roomy ? "p-1.5" : "p-1",
          )}
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                ref={(el) => { tabRefs.current[tab.id] = el; }}
                onClick={() => onSelect(tab.id)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative flex min-h-[44px] items-center gap-2 rounded-lg text-sm font-medium",
                  "whitespace-nowrap transition-colors duration-200",
                  roomy ? "px-4" : "px-3",
                  isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <tab.icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>

                {/* Animated pill indicator */}
                {isActive && (
                  <motion.div
                    layoutId="settings-tab-indicator"
                    className="absolute inset-0 bg-background rounded-lg shadow-sm border border-border/50 -z-10"
                    transition={{ type: "spring", stiffness: 500, damping: 35 }}
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Scroll fade indicators */}
      {showLeftFade && (
        <div className="absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-background to-transparent pointer-events-none rounded-l-xl" />
      )}
      {showRightFade && (
        <div className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-background to-transparent pointer-events-none rounded-r-xl" />
      )}
    </div>
  );
};

export const SettingsLayout = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'account';
  const [activeTab, setActiveTab] = useState(initialTab);
  const { isMobile, isTablet } = useBreakpoint();
  const { isAdmin } = useUserRole();

  // Sync activeTab when URL ?tab= changes (e.g. Stripe Connect onboarding return, deep links).
  useEffect(() => {
    const urlTab = searchParams.get('tab');
    if (urlTab && urlTab !== activeTab) {
      setActiveTab(urlTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Push activeTab into URL so the tab is shareable / refresh-stable.
  // Preserves any other query params already on the URL.
  useEffect(() => {
    const urlTab = searchParams.get('tab');
    if (urlTab === activeTab) return;
    const next = new URLSearchParams(searchParams);
    next.set('tab', activeTab);
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // Filter tabs based on user role
  const settingsTabs = useMemo(() => {
    return allSettingsTabs.filter(tab => {
      if (tab.requiresAdmin && !isAdmin) return false;
      return true;
    });
  }, [isAdmin]);

  const renderContent = () => {
    switch (activeTab) {
      case "account":
        return <MyAccountSection />;
      case "team":
        return <TeamSection />;
      case "business":
        return isAdmin ? <BusinessProfileSection /> : null;
      case "locations":
        return isAdmin ? <LocationsSection /> : null;
      case "notifications":
        return <NotificationSettingsSection />;
      case "subscription":
        return <SubscriptionSection />;
      case "integrations":
        return <IntegrationsSection />;
      case "data":
        return <DataManagementSection />;
      case "payments":
        return <PaymentMethodsSection />;
      case "marketplace":
        return isAdmin ? <MarketplaceSection /> : null;
      case "legal":
        return <LegalSection />;
      default:
        return <MyAccountSection />;
    }
  };

  // Phone and tablet: page title, then the scrolling section strip, then the section.
  if (isMobile || isTablet) {
    return (
      <div className={isMobile ? "space-y-4" : "space-y-6"}>
        <div className="flex items-center gap-2">
          <Settings className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
          <h1 className="text-xl font-semibold">Settings</h1>
        </div>

        <SettingsNav
          variant="strip"
          tabs={settingsTabs}
          activeTab={activeTab}
          onSelect={setActiveTab}
          roomy={isTablet}
        />

        <div className="min-w-0">
          {renderContent()}
        </div>
      </div>
    );
  }

  // Desktop Layout: Sidebar + Content
  return (
    <div className="flex gap-6">
      {/* Sidebar Navigation */}
      <Card className="w-64 h-fit sticky top-4 p-4 shrink-0">
        <div className="flex items-center gap-2 mb-6 pb-4 border-b">
          <Settings className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
          <h1 className="font-semibold">Settings</h1>
        </div>

        <SettingsNav variant="sidebar" tabs={settingsTabs} activeTab={activeTab} onSelect={setActiveTab} />
      </Card>

      {/* Main Content */}
      <div className="flex-1 min-w-0">
        {renderContent()}
      </div>
    </div>
  );
};

export default SettingsLayout;
