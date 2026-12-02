import { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  Mail, 
  Clock, 
  RefreshCw,
  Trash2,
  Loader2
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useTeam } from "@/contexts/TeamContext";
import { describeError } from "@/lib/describeError";
import { describeFunctionError } from "@/lib/functionError";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDistanceToNow } from "date-fns";

interface PendingInvitation {
  id: string;
  email: string;
  role: string;
  created_at: string;
  expires_at: string | null;
}

interface TeamInvitationsSectionProps {
  /** Changes when an invitation was sent from the Team Hub header, so the list reloads. */
  refreshKey?: number;
}

export const TeamInvitationsSection = ({ refreshKey = 0 }: TeamInvitationsSectionProps) => {
  const { toast } = useToast();
  const { currentTeam } = useTeam();
  
  const [invitations, setInvitations] = useState<PendingInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchInvitations = async () => {
    if (!currentTeam?.id) return;
    try {
      setLoading(true);
      
      const { data, error } = await supabase
        .from("user_invitations")
        .select("*")
        .eq("status", "pending")
        .eq("team_id", currentTeam.id)
        .order("created_at", { ascending: false });

      if (error) throw error;
      setInvitations(data || []);
      setLoadError(null);
    } catch (error) {
      console.error("Error fetching invitations:", error);
      // Shown in place of the list: a failed load must not read as "No pending invitations".
      setLoadError(describeError(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInvitations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTeam?.id, refreshKey]);

  const handleResend = async (invitation: PendingInvitation) => {
    setActionLoading(invitation.id);
    try {
      const { data, error } = await supabase.functions.invoke("invite-user", {
        body: { resendId: invitation.id },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      toast({
        title: "Invitation resent",
        description: `A new invitation email was sent to ${invitation.email}`,
      });

      fetchInvitations();

    } catch (error) {
      toast({
        title: "Failed to resend invitation",
        description: await describeFunctionError(error),
        variant: "destructive",
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleCancel = async (invitation: PendingInvitation) => {
    setActionLoading(invitation.id);
    try {
      const { error } = await supabase
        .from("user_invitations")
        .delete()
        .eq("id", invitation.id);

      if (error) throw error;

      toast({
        title: "Invitation cancelled",
        description: `Invitation to ${invitation.email} has been cancelled`,
      });

      fetchInvitations();
    } catch (error) {
      toast({
        title: "Failed to cancel invitation",
        description: describeError(error),
        variant: "destructive",
      });
    } finally {
      setActionLoading(null);
    }
  };

  const isExpired = (expiresAt: string | null) => {
    if (!expiresAt) return false;
    return new Date(expiresAt) < new Date();
  };

  if (loading) {
    return (
      <Card className="p-6">
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          {[1, 2].map(i => (
            <div key={i} className="flex items-center justify-between py-4 border-b">
              <div className="space-y-2">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-32" />
              </div>
              <Skeleton className="h-8 w-20" />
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
          <div>
            <h3 className="text-lg font-semibold">Pending Invitations</h3>
            {!loadError && (
              <p className="text-sm text-muted-foreground">
                {invitations.length} pending invitation{invitations.length !== 1 ? "s" : ""}
              </p>
            )}
          </div>

          <div className="divide-y">
            {loadError ? (
              <div role="alert" className="py-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm">
                  Couldn't load invitations. <span className="text-muted-foreground">{loadError}</span>
                </p>
                <Button variant="outline" size="sm" className="shrink-0 self-start" onClick={fetchInvitations}>
                  Retry
                </Button>
              </div>
            ) : invitations.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                <Mail className="w-12 h-12 mx-auto mb-4 opacity-50" aria-hidden="true" />
                <p>No pending invitations</p>
                <p className="text-sm">Use Invite Member above to add someone to the team.</p>
              </div>
            ) : (
              invitations.map((invitation) => {
                const expired = isExpired(invitation.expires_at);
                
                return (
                  <div key={invitation.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Mail className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
                        <span className="font-medium break-all">{invitation.email}</span>
                        <Badge variant="outline" className="capitalize">{invitation.role}</Badge>
                        {expired && (
                          <Badge variant="destructive">Expired</Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        Sent {formatDistanceToNow(new Date(invitation.created_at), { addSuffix: true })}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-[40px] md:min-h-0"
                        onClick={() => handleResend(invitation)}
                        disabled={actionLoading === invitation.id}
                      >
                        {actionLoading === invitation.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-label="Working" />
                        ) : (
                          <>
                            <RefreshCw className="w-4 h-4 mr-1" aria-hidden="true" />
                            Resend
                          </>
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCancel(invitation)}
                        disabled={actionLoading === invitation.id}
                        className="text-destructive hover:text-destructive min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0"
                        aria-label={`Cancel invitation to ${invitation.email}`}
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Card>
    </>
  );
};