import { useState, useEffect } from "react";
import { SettingsSection } from "@/components/dashboard/settings/SettingsSection";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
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
import { feedTime } from "@/lib/teamDateTime";
import { humanizeKey } from "@/lib/teamHubLabels";

// Rows sit on the page surface, so they carry no horizontal padding: their text lines up with the title.
const ROW = "";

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
      <SettingsSection title="Pending invitations">
        {[1, 2].map(i => (
          <div key={i} className={`${ROW} flex items-center justify-between py-4`}>
            <div className="space-y-2">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-32" />
            </div>
            <Skeleton className="h-8 w-20" />
          </div>
        ))}
      </SettingsSection>
    );
  }

  return (
    <SettingsSection
      title="Pending invitations"
      description={
        // The count only when there is something to count: with none, the empty state below says it once.
        loadError || invitations.length === 0 ? undefined : (
          <span className="tabular-nums">
            {invitations.length} pending invitation{invitations.length !== 1 ? "s" : ""}
          </span>
        )
      }
    >
      {loadError ? (
        <div role="alert" className={`${ROW} py-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
          <p className="text-sm">
            Couldn't load invitations. <span className="text-muted-foreground">{loadError}</span>
          </p>
          <Button variant="outline" size="sm" className="shrink-0 self-start" onClick={fetchInvitations}>
            Retry
          </Button>
        </div>
      ) : invitations.length === 0 ? (
        <div className={`${ROW} py-10 text-center`}>
          <p className="text-sm font-medium text-foreground">No pending invitations</p>
          <p className="mt-1 text-sm text-muted-foreground">Use Invite member above to add someone to the team.</p>
        </div>
      ) : (
        invitations.map((invitation) => {
          const expired = isExpired(invitation.expires_at);
          // Relative inside a week, the date after that; the full date and time on hover.
          const sent = feedTime(invitation.created_at);

          return (
            <div key={invitation.id} className={`${ROW} flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between`}>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium break-all">{invitation.email}</span>
                  <Badge variant="neutral">{humanizeKey(invitation.role)}</Badge>
                  {expired && (
                    <Badge variant="warning">Expired</Badge>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Sent{" "}
                  <time dateTime={invitation.created_at} title={sent.title} className="tabular-nums">
                    {sent.text}
                  </time>
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-[40px] lg:min-h-0"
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
                  className="text-destructive-text hover:text-destructive-text min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0"
                  aria-label={`Cancel invitation to ${invitation.email}`}
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          );
        })
      )}
    </SettingsSection>
  );
};