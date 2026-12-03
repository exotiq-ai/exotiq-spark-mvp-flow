import { useState } from "react";
import { ModuleTabs, TabsContent, type ModuleTab } from "@/components/common/ModuleTabs";
import { ModuleHeader } from "@/components/dashboard/ModuleHeader";
import { Button } from "@/components/ui/button";
import { Users, UserPlus, Activity, History, AtSign } from "lucide-react";
import { TeamDirectorySection } from "./TeamDirectorySection";
import { TeamInvitationsSection } from "./TeamInvitationsSection";
import { TeamActivityDashboard } from "./TeamActivityDashboard";
import { RoleAuditLogSection } from "./RoleAuditLogSection";
import { TeamGroupsPanel } from "./TeamGroupsPanel";
import { useUserRole } from "@/hooks/useUserRole";
import { InviteUserDialog } from "@/components/dialogs/InviteUserDialog";

// The shared page header and the shared tab bar (its scrolling variant: five labelled tabs do not fit a
// phone as equal columns). That gives Team Hub the same title size as every module, an edge cue when tabs
// are off-screen, the active tab brought into view, and the open tab in the address (?tab=invitations).
const TEAM_TABS: ModuleTab[] = [
  { id: "activity", label: "Activity", icon: Activity },
  { id: "directory", label: "Directory", icon: Users },
  { id: "groups", label: "Groups", icon: AtSign },
];
const ADMIN_TABS: ModuleTab[] = [
  { id: "invitations", label: "Invitations", icon: UserPlus },
  { id: "audit", label: "Audit log", icon: History },
];

// Team Hub is a page of its own and the one home for the team's tools: Settings → Team links here instead of
// drawing a second copy. There is no Settings tab: every control it held was saved and read by nothing (company
// name, timezone, the two notification switches, "require two-factor"), except the session timeout, which is a
// personal setting and now sits in Settings → My Account.
export const TeamHub = () => {
  const { isAdmin } = useUserRole();
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  // Bumped after an invitation is sent, so the Invitations tab reloads its list.
  const [inviteRefreshKey, setInviteRefreshKey] = useState(0);

  const tabs = isAdmin ? [...TEAM_TABS, ...ADMIN_TABS] : TEAM_TABS;

  return (
    <div className="space-y-4">
      <ModuleHeader title="Team Hub" description="Manage your team members, groups and activity">
        {isAdmin && (
          <Button onClick={() => setShowInviteDialog(true)} className="gap-2">
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Invite member
          </Button>
        )}
      </ModuleHeader>

      <ModuleTabs tabs={tabs} variant="scroll" defaultValue="activity">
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
      </ModuleTabs>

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
