import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { moduleIdToPath, pathToModuleId } from "@/lib/moduleRoutes";
import { requestGlobalSearch } from "@/lib/shellEvents";
import { useUserRole } from "@/hooks/useUserRole";
import {
  MoreHorizontal,
  Shield,
  Wrench,
  Settings,
  User,
  HelpCircle,
  ChevronRight,
  TrendingUp,
  Brain,
  BarChart3,
  DollarSign,
  Users,
  Activity,
  Search,
  type LucideIcon
} from "lucide-react";
import { cn } from "@/lib/utils";
import { featureFlags } from "@/lib/featureFlags";
import { activePhoneTab, phoneMoreGroups, phoneNavTabs } from "@/lib/phoneNav";
import { MobileLocationSelector } from "./MobileLocationSelector";
import { PHONE_TAB_MARKER_CLASS, phoneTabClass } from "./phoneTabStyle";

/**
 * The icon and the one-line description for each page More can list (names come from phoneNav.ts).
 * Descriptions say what is on the page in a few plain words, short enough to fit a 360 px phone
 * without being cut ("AI-powered pricing & demand intelligen…" was marketing copy, truncated).
 */
const ITEM_DETAILS: Record<string, { description: string; icon: LucideIcon }> = {
  customers: { description: "Profiles and rental history", icon: Users },
  pulse: { description: "What is happening now", icon: BarChart3 },
  motoriq: { description: "Pricing and demand", icon: TrendingUp },
  core: { description: "Ask Rari about your fleet", icon: Brain },
  vault: { description: "Documents, payments and claims", icon: Shield },
  margin: { description: "Profit, expenses and payouts", icon: DollarSign },
  "team-hub": { description: "Members, invitations and activity", icon: Activity },
  settings: { description: "Account and business settings", icon: Settings },
  "super-admin": { description: "Platform controls", icon: Wrench },
};

/** Where the app's support mail goes; the same address the dashboard's "Contact Support" uses. */
const SUPPORT_MAILTO = "mailto:hello@exotiq.ai?subject=Help%20with%20exotiq%20Command%20Center";

interface MobileMoreMenuProps {
  onAddLocation?: () => void;
  activeModule?: string;
  onModuleChange?: (moduleId: string) => void;
  isSuperAdmin?: boolean;
}

export const MobileMoreMenu = ({ onAddLocation, activeModule: activeModuleProp, onModuleChange, isSuperAdmin = false }: MobileMoreMenuProps) => {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const activeModule = activeModuleProp ?? pathToModuleId(location.pathname);
  const { hasRoleOrHigher, loading: roleLoading } = useUserRole();

  // Which pages More lists, and in what order, is decided in phoneNav.ts (the sidebar's groups,
  // minus Home / Bookings / Fleet, which have a tab of their own). Team Hub is for managers and
  // up, as in the sidebar. (Team messages are the speech-bubble button in the phone header.)
  const menuGroups = phoneMoreGroups({
    margin: featureFlags.margin,
    teamHub: hasRoleOrHigher('manager'),
    superAdmin: isSuperAdmin,
  });

  const openSearch = () => {
    if (navigator.vibrate) navigator.vibrate(10);
    setOpen(false);
    // Let the sheet finish closing so it does not take focus back from the search box.
    window.setTimeout(requestGlobalSearch, 250);
  };

  const openProfile = () => {
    if (navigator.vibrate) navigator.vibrate(10);
    navigate(moduleIdToPath("settings", { tab: "account" }));
    setOpen(false);
  };

  const handleItemClick = (itemId: string) => {
    if (navigator.vibrate) navigator.vibrate(10);
    if (itemId === 'super-admin') {
      if (onModuleChange) {
        onModuleChange(itemId);
      } else {
        navigate('/super-admin');
      }
      setOpen(false);
      return;
    }

    if (onModuleChange) {
      onModuleChange(itemId);
    } else {
      navigate(moduleIdToPath(itemId));
    }
    setOpen(false);
  };

  // Lit whenever the page on screen is not one of the tabs beside it (it used to stay dark on
  // FleetCopilot and on any page missing from a hand-kept list).
  const isActive = activePhoneTab(activeModule, phoneNavTabs(hasRoleOrHigher, { roleLoading })) === "more";

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          className={phoneTabClass(isActive)}
          aria-label="More"
          aria-current={isActive ? "true" : undefined}
        >
          {isActive && <span className={PHONE_TAB_MARKER_CLASS} aria-hidden="true" />}
          <MoreHorizontal className="h-5 w-5 mb-0.5" strokeWidth={isActive ? 2.5 : 2} />
          <span className="text-xs font-semibold tracking-tight">More</span>
        </motion.button>
      </SheetTrigger>
      <SheetContent side="bottom" className="rounded-t-3xl p-0 max-h-[85vh] flex flex-col">
        {/* Drag Handle */}
        <div className="flex justify-center py-2 shrink-0">
          <div className="w-10 h-1 rounded-full bg-muted-foreground/30" />
        </div>

        <SheetHeader className="text-left px-4 pb-3 shrink-0">
          <SheetTitle className="text-base font-semibold">More</SheetTitle>
        </SheetHeader>

        {/* Scrollable region */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-8">
          {/* Mobile Location Selector */}
          <div className="mb-4">
            <MobileLocationSelector onAddLocation={onAddLocation} />
          </div>

          {/* Search: the header search box is desktop-only, so the phone gets it here */}
          <button
            type="button"
            onClick={openSearch}
            className="mb-5 w-full min-h-[44px] flex items-center gap-3 rounded-xl border border-border bg-background px-3.5 text-sm text-muted-foreground active:bg-muted transition-colors"
          >
            <Search className="h-4 w-4 shrink-0" />
            <span className="truncate">Search vehicles, customers, bookings</span>
          </button>

          {/* Primary navigation, grouped the same way as the desktop sidebar. Each group is one
              surface of plain rows with hairlines between them (they used to be separate boxes,
              each with a boxed icon). The page you are on is a Gulf Blue tint, as in the sidebar. */}
          <nav aria-label="More pages" className="space-y-5 mb-5">
            {menuGroups.map((group) => (
              <div key={group.id} className="space-y-1.5">
                <p className="px-1 text-xs font-medium text-muted-foreground">
                  {group.label}
                </p>
                <div className="overflow-hidden rounded-xl border border-border divide-y divide-border">
                {group.items.map((item) => {
                  const details = ITEM_DETAILS[item.id];
                  if (!details) return null;
                  const Icon = details.icon;
                  const isCurrent = activeModule === item.id;
                  return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleItemClick(item.id)}
                    aria-current={isCurrent ? "page" : undefined}
                    className={cn(
                      "w-full min-h-[56px] flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors",
                      isCurrent ? "bg-primary/10" : "bg-card active:bg-muted"
                    )}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Icon
                        className={cn("h-5 w-5 shrink-0", isCurrent ? "text-primary-text" : "text-muted-foreground")}
                        aria-hidden="true"
                      />
                      <div className="text-left min-w-0">
                        <p className={cn("font-medium text-sm truncate", isCurrent && "text-primary-text")}>{item.label}</p>
                        <p className="text-xs text-muted-foreground truncate">{details.description}</p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                  </button>
                  );
                })}
                </div>
              </div>
            ))}
          </nav>

          {/* Divider */}
          <div className="h-px bg-border my-3" />

          {/* Secondary items. Both used to point at pages that do not exist (/dashboard/help,
              /dashboard/profile) and landed on the dashboard. */}
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={openProfile}
              className="w-full min-h-[44px] flex items-center gap-3 px-3 py-3 rounded-xl text-muted-foreground active:bg-muted/50 transition-colors"
            >
              <User className="h-5 w-5" />
              <span className="text-sm font-medium">Profile</span>
            </button>
            <a
              href={SUPPORT_MAILTO}
              onClick={() => setOpen(false)}
              className="w-full min-h-[44px] flex items-center gap-3 px-3 py-3 rounded-xl text-muted-foreground active:bg-muted/50 transition-colors"
            >
              <HelpCircle className="h-5 w-5" />
              <span className="text-sm font-medium">Help and support</span>
            </a>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};
