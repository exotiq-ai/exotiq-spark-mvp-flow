import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Users, UserPlus, Activity, History, AtSign } from "lucide-react";
import { TeamDirectorySection } from "./TeamDirectorySection";
import { TeamInvitationsSection } from "./TeamInvitationsSection";
import { TeamActivityDashboard } from "./TeamActivityDashboard";
import { RoleAuditLogSection } from "./RoleAuditLogSection";
import { TeamGroupsPanel } from "./TeamGroupsPanel";
import { useUserRole } from "@/hooks/useUserRole";
import { InviteUserDialog } from "@/components/dialogs/InviteUserDialog";

// Labelled on every width, at least 44 px tall below md, and never squeezed: the row scrolls sideways instead
// of crushing its labels. The bar is the module tab bar: a hairline with the active tab underlined in the one
// accent colour (the same bar the other modules use), not a pill.
// The hairline is an inset shadow, not a border: the list scrolls sideways, and a tab pulled 1 px over a real
// border would be clipped by that scroll box.
const TAB_LIST =
  "flex h-auto w-full items-stretch justify-start gap-1 overflow-x-auto scrollbar-hide rounded-none bg-transparent p-0 shadow-[inset_0_-1px_0_0_hsl(var(--border))]";
const TAB_TRIGGER = [
  "relative shrink-0 gap-2 min-h-[44px] rounded-none border-b-2 border-transparent px-3 py-2",
  "text-sm font-medium text-muted-foreground hover:text-foreground",
  "data-[state=active]:border-accent data-[state=active]:bg-transparent data-[state=active]:text-foreground",
  "data-[state=active]:shadow-none",
].join(" ");
const TAB_ICON = "h-4 w-4 shrink-0";

// Team Hub is a page of its own and the one home for the team's tools: Settings → Team links here instead of
// drawing a second copy. There is no Settings tab: every control it held was saved and read by nothing (company
// name, timezone, the two notification switches, "require two-factor"), except the session timeout, which is a
// personal setting and now sits in Settings → My Account.
export const TeamHub = () => {
  const { isAdmin } = useUserRole();
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  // Bumped after an invitation is sent, so the Invitations tab reloads its list.
  const [inviteRefreshKey, setInviteRefreshKey] = useState(0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">Team Hub</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage your team members, groups and activity</p>
        </div>
        {isAdmin && (
          <Button onClick={() => setShowInviteDialog(true)} className="w-full gap-2 sm:w-auto shrink-0">
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Invite Member
          </Button>
        )}
      </div>

      <Tabs defaultValue="activity" className="space-y-6">
        <TabsList className={TAB_LIST}>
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
        </TabsList>

        <TabsContent value="activity" className="mt-0">
          <TeamActivityDashboard />
        </TabsContent>

        <TabsContent value="directory" className="mt-0">
          <TeamDirectorySection />
        </TabsContent>

        <TabsContent value="groups" className="mt-0">
          <TeamGroupsPanel />
        </TabsContent>

        {isAdmin && (
          <TabsContent value="invitations" className="mt-0">
            <TeamInvitationsSection refreshKey={inviteRefreshKey} />
          </TabsContent>
        )}

        {isAdmin && (
          <TabsContent value="audit" className="mt-0">
            <RoleAuditLogSection />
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
