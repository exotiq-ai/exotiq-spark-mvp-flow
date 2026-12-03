import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/hooks/useProfile";
import { LogOut, MessageSquare, Search } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { EnhancedGlobalSearch } from "@/components/common/EnhancedGlobalSearch";
import { requestGlobalSearch } from "@/lib/shellEvents";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { UnifiedNotificationCenter } from "@/components/common/UnifiedNotificationCenter";
import { LocationSwitcher } from "@/components/common/LocationSwitcher";
import { AddLocationDialog } from "@/components/dialogs/AddLocationDialog";
import { useTeam } from "@/contexts/TeamContext";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface DashboardHeaderProps {
  onOpenChat?: () => void;
  onOpenRari?: (query?: string) => void;
  /** Unread team messages, counted by the page (one conversations load, not two). */
  unreadMessages?: number;
}

export const DashboardHeader = ({ onOpenChat, onOpenRari, unreadMessages = 0 }: DashboardHeaderProps) => {
  const { user, signOut } = useAuth();
  const { profile, displayName } = useProfile();
  const { currentTeam, refreshTeam } = useTeam();
  const [addLocationOpen, setAddLocationOpen] = useState(false);

  const totalUnread = unreadMessages;

  const getInitials = () => {
    return displayName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  const handleLocationAdded = async () => {
    setAddLocationOpen(false);
    await refreshTeam();
  };

  return (
    <>
    {/* Solid, with a hairline underneath: no translucency, no blur. */}
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background">
      {/* Same gutters and max width as the page below, so the header and the content share an edge. */}
      <div className="mobile-padding">
      <div className="max-w-7xl mx-auto flex h-14 sm:h-16 items-center justify-between gap-2 sm:gap-4">
        {/* The exotiq mark lives in the sidebar, which is always beside this header; here it was a
            second copy 60 px away. The header carries the team's own logo instead, once. */}
        {/* This group is the one that gives way when the row is tight: the logo keeps its size, the
            location picker shrinks and truncates its label. It used to overflow instead, and ran
            under the search button on a tablet. */}
        <div className="flex flex-1 lg:flex-none flex-row items-center gap-2 sm:gap-3 min-w-0">
          {currentTeam?.logo_url && (
            <img
              src={currentTeam.logo_url}
              alt={currentTeam.name || "Company logo"}
              className="h-7 sm:h-8 w-auto shrink-0 object-contain max-w-[96px] lg:max-w-[160px]"
            />
          )}
          <LocationSwitcher onAddLocation={() => setAddLocationOpen(true)} />
        </div>
        
        {/* From 1024 px: beside the sidebar on a tablet it overlapped the logo and location picker */}
        <div className="hidden lg:flex flex-1 max-w-md mx-4">
          <EnhancedGlobalSearch onOpenRari={onOpenRari} />
        </div>

        {/* Never shrinks: five 40 px controls keep their size and their gaps at every width. */}
        <div className="flex shrink-0 items-center space-x-2">
          {/* Below 1024 px the search box is hidden; this opens the same dialog. */}
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={requestGlobalSearch}
            aria-label="Search"
          >
            <Search className="h-5 w-5" aria-hidden="true" />
          </Button>

          <UnifiedNotificationCenter />
          
          {/* Team Chat Button */}
          <TooltipProvider delayDuration={300}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative"
                  onClick={onOpenChat}
                  aria-label={totalUnread > 0 ? `Team messages, ${totalUnread} unread` : 'Team messages'}
                >
                  <MessageSquare className="h-5 w-5" aria-hidden="true" />
                  {totalUnread > 0 && (
                    // The bell's badge: 20 px, 12 px digits, Gulf Blue. Red is kept for a count that needs action.
                    <span className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-xs leading-none font-semibold min-w-5 h-5 rounded-full flex items-center justify-center px-1">
                      {totalUnread > 9 ? '9+' : totalUnread}
                    </span>
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>Team messages{totalUnread > 0 ? ` (${totalUnread > 99 ? '99+' : totalUnread})` : ''}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
          
          <ThemeToggle />
          
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="relative h-10 w-10 rounded-full" aria-label="Account menu">
                <Avatar>
                  <AvatarImage src={profile?.avatar_url || undefined} />
                  <AvatarFallback className="bg-primary text-primary-foreground">
                    {getInitials()}
                  </AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56" align="end" forceMount>
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium leading-none">{displayName}</p>
                  <p className="text-xs leading-none text-muted-foreground">
                    {user?.email}
                  </p>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={(e) => {
                  e.preventDefault();
                  void signOut();
                }}
                className="text-destructive-text focus:text-destructive-text cursor-pointer"
              >
                <LogOut className="mr-2 h-4 w-4" />
                <span>Sign out</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      </div>
    </header>

    <AddLocationDialog
      open={addLocationOpen}
      onOpenChange={setAddLocationOpen}
      onSuccess={handleLocationAdded}
    />
    </>
  );
};
