import { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { 
  Search, 
  MoreVertical, 
  Shield, 
  Users, 
  Eye, 
  Wrench,
  UserMinus,
  UserPlus,
  Edit
} from "lucide-react";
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

const roleConfig: Record<AppRole, { icon: React.ElementType; color: string; label: string }> = {
  // Each carries its own hover so a static badge does not flash the Badge default (primary) on hover.
  owner: { icon: Shield, color: "bg-primary text-primary-foreground hover:bg-primary", label: "Owner" },
  admin: { icon: Shield, color: "bg-destructive/10 text-destructive hover:bg-destructive/10", label: "Admin" },
  manager: { icon: Users, color: "bg-warning/10 text-warning hover:bg-warning/10", label: "Manager" },
  operator: { icon: Wrench, color: "bg-success/10 text-success hover:bg-success/10", label: "Operator" },
  viewer: { icon: Eye, color: "bg-muted text-muted-foreground hover:bg-muted", label: "Viewer" },
};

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
      <Card className="p-6">
        <div className="space-y-4">
          <Skeleton className="h-10 w-full" />
          {[1, 2, 3].map(i => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="h-10 w-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-48" />
              </div>
            </div>
          ))}
        </div>
      </Card>
    );
  }

  return (
    <>
      <Card className="p-6">
        <div className="space-y-4">
          {/* Header with stats */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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

            {/* Both groups are always named, so it is clear that inactive members exist. */}
            <div role="group" aria-label="Show members" className="flex items-center gap-2 shrink-0">
              <Button
                variant={!showInactive ? "default" : "outline"}
                size="sm"
                className="flex-1 min-h-[40px] sm:flex-none md:min-h-0 tabular-nums"
                aria-pressed={!showInactive}
                onClick={() => setShowInactive(false)}
              >
                Active {activeCount}
              </Button>
              <Button
                variant={showInactive ? "default" : "outline"}
                size="sm"
                className="flex-1 min-h-[40px] sm:flex-none md:min-h-0 tabular-nums"
                aria-pressed={showInactive}
                onClick={() => setShowInactive(true)}
              >
                Inactive {inactiveCount}
              </Button>
            </div>
          </div>

          {/* Team list */}
          <div className="divide-y">
            {loadError ? (
              <div role="alert" className="py-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm">
                  Couldn't load team members. <span className="text-muted-foreground">{loadError}</span>
                </p>
                <Button variant="outline" size="sm" className="shrink-0 self-start" onClick={fetchTeamMembers}>
                  Retry
                </Button>
              </div>
            ) : filteredMembers.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                {showInactive ? "No inactive members" : "No team members found"}
              </div>
            ) : (
              filteredMembers.map((member) => {
                const config = roleConfig[member.role];
                const Icon = config.icon;

                return (
                  <div 
                    key={member.id} 
                    className={`flex items-center justify-between gap-3 py-4 ${!member.is_active ? 'opacity-60' : ''}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar className="shrink-0">
                        <AvatarImage src={member.avatar_url || undefined} />
                        <AvatarFallback>
                          {member.name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2)}
                        </AvatarFallback>
                      </Avatar>
                      
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-medium truncate">{member.name}</span>
                          {member.isCurrentUser && (
                            <Badge variant="outline" className="text-xs shrink-0">You</Badge>
                          )}
                          {!member.is_active && (
                            <Badge variant="outline" className="text-xs shrink-0">Inactive</Badge>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground truncate">{member.email}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-3 shrink-0">
                      <Badge className={config.color}>
                        <Icon className="w-3 h-3 mr-1" aria-hidden="true" />
                        {config.label}
                      </Badge>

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
                              Edit Role
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {member.is_active ? (
                              <DropdownMenuItem 
                                onClick={() => setDeactivateUser(member)}
                                className="text-warning"
                              >
                                <UserMinus className="w-4 h-4 mr-2" />
                                Deactivate
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem 
                                onClick={() => handleReactivate(member)}
                                className="text-success"
                              >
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
          </div>
        </div>
      </Card>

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