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
  Settings,
  User,
  HelpCircle,
  ChevronRight,
  TrendingUp,
  Brain,
  BarChart3,
  Car,
  DollarSign,
  Users,
  Activity,
  Search,
  type LucideIcon
} from "lucide-react";
import { cn } from "@/lib/utils";
import { featureFlags } from "@/lib/featureFlags";
import { MobileLocationSelector } from "./MobileLocationSelector";

interface MoreItem {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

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
  const { hasRoleOrHigher } = useUserRole();

  // Intelligence group items
  const intelligenceItems: MoreItem[] = [
    { id: "motoriq", label: "MotorIQ", description: "AI-powered pricing & demand intelligence", icon: TrendingUp },
    { id: "core", label: "FleetCopilot™", description: "AI-powered fleet assistant", icon: Brain },
    { id: "vault", label: "Vault", description: "Documents & Knowledge Base", icon: Shield },
    ...(featureFlags.margin
      ? [{ id: "margin", label: "Margin", description: "Per-vehicle P&L, expenses & partner payouts", icon: DollarSign }]
      : []),
  ];

  // Operations group items
  const operationsItems: MoreItem[] = [
    { id: "customers", label: "Customers", description: "CRM & customer profiles", icon: Users },
    { id: "fleet", label: "Fleet", description: "Vehicle ops & task management", icon: Car },
    { id: "pulse", label: "Pulse", description: "Analytics & performance insights", icon: BarChart3 },
  ];

  // Team: the desktop sidebar has Team Hub for managers and up; the phone had no way to reach it.
  // (Team messages are the speech-bubble button in the phone header.)
  const teamItems: MoreItem[] = hasRoleOrHigher('manager')
    ? [{ id: "team-hub", label: "Team Hub", description: "Members, invitations & activity", icon: Activity }]
    : [];

  // Management items
  const managementItems: MoreItem[] = [
    { 
      id: "settings", 
      label: "Settings", 
      description: "Preferences & Account",
      icon: Settings 
    },
    ...(isSuperAdmin ? [{
      id: "super-admin",
      label: "Super Admin",
      description: "Platform controls",
      icon: Shield,
    }] : []),
  ];

  const menuGroups = [
    { id: "operations", label: "Operations", items: operationsItems },
    { id: "intelligence", label: "Intelligence", items: intelligenceItems },
    { id: "team", label: "Team", items: teamItems },
    { id: "management", label: "Management", items: managementItems },
  ].filter((group) => group.items.length > 0);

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

  const isActive = ["motoriq", "pulse", "vault", "margin", "fleet", "customers", "team-hub", "settings", "super-admin"].includes(activeModule);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <motion.button
          whileTap={{ scale: 0.92 }}
          className={cn(
            "flex flex-col items-center justify-center py-2 px-1 rounded-2xl transition-colors min-h-[56px]",
            isActive
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground active:bg-muted/50"
          )}
          aria-label="More options"
        >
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
          <SheetTitle className="text-base font-semibold">More Options</SheetTitle>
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

          {/* Primary navigation, grouped the same way as the desktop sidebar */}
          <nav aria-label="More pages" className="space-y-5 mb-5">
            {menuGroups.map((group) => (
              <div key={group.id} className="space-y-2">
                <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group.label}
                </p>
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleItemClick(item.id)}
                    aria-current={activeModule === item.id ? "page" : undefined}
                    className={cn(
                      "w-full flex items-center justify-between p-3.5 rounded-2xl transition-colors",
                      activeModule === item.id
                        ? "bg-primary/10 border border-primary/20"
                        : "bg-muted/40 active:bg-muted"
                    )}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className={cn(
                        "w-11 h-11 rounded-xl flex items-center justify-center shrink-0",
                        activeModule === item.id ? "bg-primary text-primary-foreground" : "bg-background shadow-sm"
                      )}>
                        <item.icon className="h-5 w-5" />
                      </div>
                      <div className="text-left min-w-0">
                        <p className={cn("font-medium text-sm truncate", activeModule === item.id && "text-primary")}>{item.label}</p>
                        <p className="text-xs text-muted-foreground truncate">{item.description}</p>
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 text-muted-foreground shrink-0" />
                  </button>
                ))}
              </div>
            ))}
          </nav>

          {/* Divider */}
          <div className="h-px bg-border/60 my-3" />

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
              <span className="text-sm font-medium">Help &amp; Support</span>
            </a>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};
