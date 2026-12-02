import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Users, UserPlus, Settings, Activity, History, AtSign } from "lucide-react";
import { TeamDirectorySection } from "./TeamDirectorySection";
import { TeamInvitationsSection } from "./TeamInvitationsSection";
import { TeamSettingsSection } from "./TeamSettingsSection";
import { TeamActivityDashboard } from "./TeamActivityDashboard";
import { RoleAuditLogSection } from "./RoleAuditLogSection";
import { TeamGroupsPanel } from "./TeamGroupsPanel";
import { useUserRole } from "@/hooks/useUserRole";
import { InviteUserDialog } from "@/components/dialogs/InviteUserDialog";

interface TeamHubProps {
  /** True when shown inside Settings → Team, where the page already has its own h1. */
  embedded?: boolean;
}

// Labelled on every width (an icon-only row of six glyphs was the phone navigation), at least 44 px tall
// below md, and never squeezed: the row scrolls sideways instead of crushing its icons.
const TAB_TRIGGER = "shrink-0 gap-2 min-h-[44px] md:min-h-0";
const TAB_ICON = "h-4 w-4 shrink-0";

export const TeamHub = ({ embedded = false }: TeamHubProps) => {
  const { isAdmin } = useUserRole();
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  // Bumped after an invitation is sent, so the Invitations tab reloads its list.
  const [inviteRefreshKey, setInviteRefreshKey] = useState(0);
  const Heading = embedded ? "h2" : "h1";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Heading className="text-2xl font-bold">Team Hub</Heading>
          <p className="text-muted-foreground">Manage your team members, activity, and settings</p>
        </div>
        {isAdmin && (
          <Button onClick={() => setShowInviteDialog(true)} className="w-full gap-2 sm:w-auto shrink-0">
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Invite Member
          </Button>
        )}
      </div>

      <Tabs defaultValue="activity" className="space-y-4">
        <TabsList className="flex h-auto w-full justify-start overflow-x-auto scrollbar-hide md:inline-flex md:w-auto md:max-w-full">
          <TabsTrigger value="activity" className={TAB_TRIGGER}>
            <Activity className={TAB_ICON} aria-hidden="true" />
            Activity
          </TabsTrigger>
          <TabsTrigger value="directory" className={TAB_TRIGGER}>
            <Users className={TAB_ICON} aria-hidden="true" />
            Directory
          </TabsTrigger>
          <TabsTrigger value="groups" className={TAB_TRIGGER}>
            <AtSign className={TAB_ICON} aria-hidden="true" />
            Groups
          </TabsTrigger>
          {isAdmin && (
            <TabsTrigger value="invitations" className={TAB_TRIGGER}>
              <UserPlus className={TAB_ICON} aria-hidden="true" />
              Invitations
            </TabsTrigger>
          )}
          {isAdmin && (
            <TabsTrigger value="audit" className={TAB_TRIGGER}>
              <History className={TAB_ICON} aria-hidden="true" />
              Audit Log
            </TabsTrigger>
          )}
          {isAdmin && (
            <TabsTrigger value="settings" className={TAB_TRIGGER}>
              <Settings className={TAB_ICON} aria-hidden="true" />
              Settings
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="activity">
          <TeamActivityDashboard />
        </TabsContent>

        <TabsContent value="directory">
          <TeamDirectorySection />
        </TabsContent>

        <TabsContent value="groups">
          <TeamGroupsPanel />
        </TabsContent>

        {isAdmin && (
          <TabsContent value="invitations">
            <TeamInvitationsSection refreshKey={inviteRefreshKey} />
          </TabsContent>
        )}

        {isAdmin && (
          <TabsContent value="audit">
            <RoleAuditLogSection />
          </TabsContent>
        )}

        {isAdmin && (
          <TabsContent value="settings">
            <TeamSettingsSection />
          </TabsContent>
        )}
      </Tabs>

      {/* The one invite entry point for the hub. */}
      <InviteUserDialog
        open={showInviteDialog}
        onOpenChange={setShowInviteDialog}
        onSuccess={() => {
          setShowInviteDialog(false);
          setInviteRefreshKey((k) => k + 1);
        }}
      />
    </div>
  );
};

export default TeamHub;
