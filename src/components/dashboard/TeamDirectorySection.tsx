import { useState, useEffect } from "react";
import { SettingsSurface } from "@/components/dashboard/settings/SettingsSection";
import { FilterChips } from "@/components/dashboard/settings/FilterChips";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { 
  Search, 
  MoreVertical, 
  UserMinus,
  UserPlus,
  Edit
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useUserRole } from "@/hooks/useUserRole";
import { useTeam } from "@/contexts/TeamContext";
import { useToast } from "@/hooks/use-toast";
import { DeactivateUserDialog } from "@/components/dialogs/DeactivateUserDialog";
import { EditUserRoleDialog } from "@/components/dialogs/EditUserRoleDialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Database } from "@/integrations/supabase/types";
import { describeError } from "@/lib/describeError";

type AppRole = Database["public"]["Enums"]["app_role"];

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  avatar_url: string | null;
  is_active: boolean;
  isCurrentUser: boolean;
}

// A role is a label, not a state: green, amber and red are kept for status. The owner is picked out in the
// primary tint; every other role is the quiet neutral badge.
const roleConfig: Record<AppRole, { variant: "neutral" | "outline"; className?: string; label: string }> = {
  owner: { variant: "outline", className: "border-transparent bg-primary/10 text-primary-text", label: "Owner" },
  admin: { variant: "neutral", label: "Admin" },
  manager: { variant: "neutral", label: "Manager" },
  operator: { variant: "neutral", label: "Operator" },
  viewer: { variant: "neutral", label: "Viewer" },
};

// Rows sit on the page surface, so they carry no horizontal padding: their text lines up with the tab bar.
const ROW = "";

export const TeamDirectorySection = () => {
  const { user } = useAuth();
  const { isAdmin, isOwner } = useUserRole();
  const { toast } = useToast();
  const { currentTeam } = useTeam();
  
  const [searchQuery, setSearchQuery] = useState("");
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  
  const [deactivateUser, setDeactivateUser] = useState<TeamMember | null>(null);
  const [editUser, setEditUser] = useState<TeamMember | null>(null);

  const fetchTeamMembers = async () => {
    if (!user?.id || !currentTeam?.id) return;
    
    try {
      setLoading(true);
      
      // Query team_members with profile join — scoped to current team only
      const { data: teamMembersData, error } = await supabase
        .from("team_members")
        .select("user_id, role, is_active, profiles(id, full_name, email, avatar_url, is_active)")
        .eq("team_id", currentTeam.id);

      if (error) throw error;

      const members: TeamMember[] = (teamMembersData || []).map(tm => {
        const profile = tm.profiles as unknown as {
          full_name: string | null;
          email: string | null;
          avatar_url: string | null;
          is_active: boolean | null;
        } | null;
        return {
          id: tm.user_id,
          name: profile?.full_name || profile?.email?.split("@")[0] || "Unknown",
          email: profile?.email || "",
          role: tm.role as AppRole,
          avatar_url: profile?.avatar_url || null,
          is_active: (tm.is_active ?? true) && (profile?.is_active ?? true),
          isCurrentUser: tm.user_id === user.id,
        };
      });

      // Sort: current user first, then by role hierarchy, then by name
      const roleOrder: AppRole[] = ["owner", "admin", "manager", "operator", "viewer"];
      members.sort((a, b) => {
        if (a.isCurrentUser) return -1;
        if (b.isCurrentUser) return 1;
        const roleCompare = roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role);
        if (roleCompare !== 0) return roleCompare;
        return a.name.localeCompare(b.name);
      });

      setTeamMembers(members);
      setLoadError(null);
    } catch (error) {
      console.error("Error fetching team members:", error);
      // Shown in place of the list: a failed load must not read as "No team members found".
      setLoadError(describeError(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTeamMembers();
  }, [user?.id, currentTeam?.id]);

  const handleReactivate = async (member: TeamMember) => {
    try {
      const { error } = await supabase.rpc('reactivate_team_member', {
        target_user_id: member.id
      });

      if (error) throw error;

      toast({
        title: "User reactivated",
        description: `${member.name} has been reactivated`,
      });

      fetchTeamMembers();
    } catch (error) {
      toast({
        title: "Failed to reactivate user",
        description: describeError(error),
        variant: "destructive",
      });
    }
  };

  const filteredMembers = teamMembers.filter(member => {
    const matchesSearch = 
      member.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      member.email.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesActive = showInactive ? !member.is_active : member.is_active;
    return matchesSearch && matchesActive;
  });

  const activeCount = teamMembers.filter(m => m.is_active).length;
  const inactiveCount = teamMembers.filter(m => !m.is_active).length;

  if (loading) {
    return (
      <SettingsSurface underTabs className="divide-y divide-border">
        <div className={cn(ROW, "py-3")}>
          <Skeleton className="h-10 w-full sm:max-w-xs" />
        </div>
        {[1, 2, 3].map(i => (
          <div key={i} className={cn(ROW, "flex items-center gap-4 py-4")}>
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
            </div>
          </div>
        ))}
      </SettingsSurface>
    );
  }

  return (
    <>
      <SettingsSurface underTabs className="divide-y divide-border">
        {/* Search and the active / inactive switch */}
        <div className={cn(ROW, "flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between")}>
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <Input
              aria-label="Search team members"
              placeholder="Search team members..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          {/* Both groups are always named, so it is clear that inactive members exist. The chosen one is
              marked with the primary tint: the one filled button on this page is Invite member. */}
          <FilterChips
            label="Show members"
            className="shrink-0 [&>button]:flex-1 sm:[&>button]:flex-none"
            options={[
              { value: "active", label: "Active", count: activeCount },
              { value: "inactive", label: "Inactive", count: inactiveCount },
            ]}
            value={showInactive ? "inactive" : "active"}
            onChange={(value) => setShowInactive(value === "inactive")}
          />
        </div>

        {/* Team list */}
        {loadError ? (
          <div role="alert" className={cn(ROW, "py-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between")}>
            <p className="text-sm">
              Couldn't load team members. <span className="text-muted-foreground">{loadError}</span>
            </p>
            <Button variant="outline" size="sm" className="shrink-0 self-start" onClick={fetchTeamMembers}>
              Retry
            </Button>
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className={cn(ROW, "py-8 text-center text-sm text-muted-foreground")}>
            {showInactive ? "No inactive members" : "No team members found"}
          </div>
        ) : (
          filteredMembers.map((member) => {
            const config = roleConfig[member.role];

            return (
              <div
                key={member.id}
                className={cn(ROW, "flex items-center justify-between gap-3 py-3")}
              >
                <div className={cn("flex items-center gap-3 min-w-0", !member.is_active && "opacity-60")}>
                  <Avatar className="shrink-0">
                    <AvatarImage src={member.avatar_url || undefined} alt="" />
                    <AvatarFallback className="bg-muted text-sm text-muted-foreground">
                      {member.name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2)}
                    </AvatarFallback>
                  </Avatar>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-medium truncate">{member.name}</span>
                      {member.isCurrentUser && (
                        <Badge variant="outline" className="text-xs shrink-0">You</Badge>
                      )}
                      {!member.is_active && (
                        <Badge variant="neutral" className="text-xs shrink-0">Inactive</Badge>
                      )}
                    </div>
                    {/* The email is the one thing that tells two members apart: on a phone the role sits on the
                        line under it instead of beside it, so the address keeps the row's width. */}
                    <p className="text-sm text-muted-foreground break-all sm:truncate">{member.email}</p>
                    <Badge variant={config.variant} className={cn("mt-1 sm:hidden", config.className)}>
                      {config.label}
                    </Badge>
                  </div>
                </div>

                <div className="flex items-center gap-1 sm:gap-3 shrink-0">
                  <Badge variant={config.variant} className={cn("hidden sm:inline-flex", config.className)}>
                    {config.label}
                  </Badge>

                  {/* Your own row has no actions menu: keep its 40 px so the role badges line up as one column. */}
                  {isAdmin && member.isCurrentUser && (
                    <span className="hidden h-10 w-10 sm:block" aria-hidden="true" data-testid="directory-actions-spacer" />
                  )}
                  {isAdmin && !member.isCurrentUser && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Actions for ${member.name}`}>
                          <MoreVertical className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setEditUser(member)}>
                          <Edit className="w-4 h-4 mr-2" />
                          Edit role
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {member.is_active ? (
                          <DropdownMenuItem
                            onClick={() => setDeactivateUser(member)}
                            className="text-warning-text focus:text-warning-text"
                          >
                            <UserMinus className="w-4 h-4 mr-2" />
                            Deactivate
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => handleReactivate(member)}>
                            <UserPlus className="w-4 h-4 mr-2" />
                            Reactivate
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              </div>
            );
          })
        )}
      </SettingsSurface>

      <DeactivateUserDialog
        open={!!deactivateUser}
        onOpenChange={(open) => !open && setDeactivateUser(null)}
        user={deactivateUser}
        onSuccess={fetchTeamMembers}
      />

      <EditUserRoleDialog
        open={!!editUser}
        onOpenChange={(open) => !open && setEditUser(null)}
        user={editUser ? {
          id: editUser.id,
          user_id: editUser.id,
          name: editUser.name,
          email: editUser.email,
          role: editUser.role === 'owner' ? 'admin' : editUser.role,
          permissions: [],
          status: editUser.is_active ? 'active' : 'inactive',
        } : null}
        onSave={async (userId, role, permissions) => {
          const { error } = await supabase
            .from('user_roles')
            .update({ role, permissions })
            .eq('user_id', userId);
          if (error) {
            toast({
              title: "Couldn't change the role",
              description: describeError(error),
              variant: "destructive",
            });
            // The dialog closes only when onSave resolves; rethrowing keeps it open on a refused update.
            throw error;
          }
          toast({ title: "Role updated" });
          fetchTeamMembers();
        }}
      />
    </>
  );
};