import { useState, useMemo, useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useBreakpoint } from "@/hooks/use-mobile";
import { useUserRole } from "@/hooks/useUserRole";
import { cn } from "@/lib/utils";
import { moduleIdToPath } from "@/lib/moduleRoutes";
import { resolveTab } from "@/lib/moduleTabParam";
import { followScrollOffset } from "@/lib/followScroll";
import { ModuleHeader } from "@/components/dashboard/ModuleHeader";
import { ModuleTabs, TabsContent } from "@/components/common/ModuleTabs";
import {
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
import { SettingsRow, SettingsSection } from "./SettingsSection";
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
import { UnsavedChangesProvider, useConfirmLeave } from "./UnsavedChangesContext";

interface SettingsTab {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  requiresAdmin?: boolean;
}

const allSettingsTabs: SettingsTab[] = [
  { id: "account", label: "My account", icon: User },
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
  <SettingsSection title="Team">
    <SettingsRow label="Members, invitations, groups and the audit log live in Team Hub.">
      <Button asChild className="w-full sm:w-auto">
        <Link to={moduleIdToPath("team-hub")}>Open Team Hub</Link>
      </Button>
    </SettingsRow>
  </SettingsSection>
);

interface SettingsNavProps {
  tabs: SettingsTab[];
  activeTab: string;
  onSelect: (tabId: string) => void;
}

// The desktop list of sections. Below lg the same list is the shared scrolling tab bar
// (ModuleTabs, variant "scroll"), which carries the edge cue and keeps the active section in view.
const SettingsNav = ({ tabs, activeTab, onSelect }: SettingsNavProps) => (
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
            "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            // You-are-here is a tint, not a solid block: eleven items, one quiet marker.
            isActive
              ? "bg-primary/10 text-primary-text"
              : "hover:bg-muted text-muted-foreground hover:text-foreground",
          )}
        >
          <tab.icon className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="text-sm font-medium">{tab.label}</span>
        </button>
      );
    })}
  </nav>
);

// The page asks before switching section while a Save-only form has unsaved edits (Keep editing /
// Discard / Save), so changing section never drops them without a word.
export const SettingsLayout = () => (
  <UnsavedChangesProvider>
    <SettingsPage />
  </UnsavedChangesProvider>
);

const SettingsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const confirmLeave = useConfirmLeave();
  const initialTab = searchParams.get('tab') || 'account';
  const [activeTab, setActiveTab] = useState(initialTab);
  const { isMobile, isTablet } = useBreakpoint();
  const { isAdmin } = useUserRole();

  // Sync activeTab when URL ?tab= changes (a link inside a form such as "Change in Settings → Business",
  // Back / Forward, the Stripe Connect return). It goes through the same question as the section list:
  // with unsaved edits the operator is asked first, and "Keep editing" puts the address back.
  useEffect(() => {
    const urlTab = searchParams.get('tab');
    if (!urlTab || urlTab === activeTab) return;
    let current = true;
    void confirmLeave().then((leave) => {
      if (!current) return;
      if (leave) {
        setActiveTab(urlTab);
        return;
      }
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', activeTab);
          return next;
        },
        { replace: true },
      );
    });
    return () => {
      current = false;
    };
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

  // The section on screen: the requested one when this person may see it, else My Account. An unknown
  // ?tab= value, or an admin-only section asked for by someone who is not an admin, never leaves the
  // navigation with nothing selected.
  const shownTab = resolveTab(
    new URLSearchParams({ tab: activeTab }),
    settingsTabs.map((tab) => tab.id),
    "account",
  );

  const selectSection = async (next: string) => {
    if (next === shownTab) return;
    if (await confirmLeave()) setActiveTab(next);
  };

  const renderContent = () => {
    switch (shownTab) {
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

  // One page header at every width (the same one every module uses), then the sections.
  return (
    <div className="space-y-4 lg:space-y-6">
      <ModuleHeader title="Settings" />

      {isMobile || isTablet ? (
        // Phone and tablet: the shared scrolling tab bar, then the section. The address is kept in step by
        // the effects above (the desktop list needs them too), so the bar does not write it a second time.
        <ModuleTabs
          tabs={settingsTabs}
          variant="scroll"
          value={shownTab}
          onValueChange={(next) => void selectSection(next)}
          urlParam={false}
          ariaLabel="Settings sections"
        >
          <TabsContent value={shownTab} className="mt-0 min-w-0">
            {renderContent()}
          </TabsContent>
        </ModuleTabs>
      ) : (
        // Desktop: section list beside the content. On a long section (Business, Marketplace) the list
        // follows the page down so it stays in view (FollowingNav; CSS sticky cannot work inside <main>).
        <div className="flex items-stretch gap-8">
          <FollowingNav>
            <SettingsNav tabs={settingsTabs} activeTab={shownTab} onSelect={(next) => void selectSection(next)} />
          </FollowingNav>

          {/* Main content: a readable measure, so a row's control is never a screen away from its label */}
          <div className="flex-1 min-w-0 max-w-4xl">
            {renderContent()}
          </div>
        </div>
      )}
    </div>
  );
};

/** Rests 24 px under the 64 px sticky header. */
const FOLLOW_GAP = 88;

/**
 * The desktop section list, kept in view on a long section: it moves down with the page, never past the
 * bottom of the row, and sits at its own place when the page is at the top (so switching between a short
 * and a long section does not move it).
 */
const FollowingNav = ({ children }: { children: React.ReactNode }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const box = boxRef.current;
      const list = listRef.current;
      if (!box || !list) return;
      const next = followScrollOffset(box.getBoundingClientRect().top, FOLLOW_GAP, box.clientHeight, list.offsetHeight);
      setOffset((prev) => (prev === next ? prev : next));
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    if (boxRef.current) observer?.observe(boxRef.current);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={boxRef} className="w-56 shrink-0">
      <div ref={listRef} style={offset ? { transform: `translateY(${offset}px)` } : undefined}>
        {children}
      </div>
    </div>
  );
};

export default SettingsLayout;
