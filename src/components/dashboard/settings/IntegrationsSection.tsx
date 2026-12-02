import { useState, useEffect } from "react";
import { SettingsRow, SettingsSection } from "./SettingsSection";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  ExternalLink,
  RefreshCw,
  Loader2
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useTeam } from "@/contexts/TeamContext";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useSearchParams } from "react-router-dom";
import { describeError } from "@/lib/describeError";
import { formatTeamDateTime } from "@/lib/teamDateTime";

interface GCalConfig {
  connected_email: string;
  calendar_name: string;
  calendar_id: string;
}

export const IntegrationsSection = () => {
  const { toast } = useToast();
  const { currentTeam } = useTeam();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isConnecting, setIsConnecting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [gcalIntegration, setGcalIntegration] = useState<{
    is_active: boolean;
    config: GCalConfig;
    last_used_at: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  // Handle gcal callback params
  useEffect(() => {
    const gcalStatus = searchParams.get("gcal");
    if (gcalStatus === "success") {
      toast({ title: "Google Calendar connected", description: "Your bookings will now sync automatically." });
      searchParams.delete("gcal");
      setSearchParams(searchParams, { replace: true });
      fetchIntegration();
    } else if (gcalStatus === "error") {
      const reason = searchParams.get("reason") || "unknown";
      toast({ title: "Connection failed", description: `Google Calendar connection failed: ${reason}`, variant: "destructive" });
      searchParams.delete("gcal");
      searchParams.delete("reason");
      setSearchParams(searchParams, { replace: true });
    }
  }, []);

  const fetchIntegration = async () => {
    if (!currentTeam?.id) { setLoading(false); return; }
    try {
      const { data } = await supabase
        .from("team_integrations")
        .select("is_active, config, last_used_at")
        .eq("team_id", currentTeam.id)
        .eq("integration_type", "google_calendar")
        .maybeSingle();
      
      if (data && data.is_active) {
        setGcalIntegration({
          is_active: true,
          config: data.config as unknown as GCalConfig,
          last_used_at: data.last_used_at,
        });
      } else {
        setGcalIntegration(null);
      }
    } catch (err) {
      console.error("Failed to fetch gcal integration:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIntegration();
  }, [currentTeam?.id]);

  const handleConnect = async () => {
    if (!currentTeam?.id) {
      toast({ title: "Error", description: "No team selected.", variant: "destructive" });
      return;
    }
    setIsConnecting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Not authenticated");

      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/gcal-auth`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ team_id: currentTeam.id }),
        }
      );
      const result = await res.json();
      if (result.url) {
        window.location.href = result.url;
      } else {
        throw new Error(result.error || "Failed to get auth URL");
      }
    } catch (err) {
      toast({ title: "Connection failed", description: describeError(err), variant: "destructive" });
      setIsConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!currentTeam?.id) return;
    setIsDisconnecting(true);
    try {
      const { error } = await supabase
        .from("team_integrations")
        .update({ is_active: false })
        .eq("team_id", currentTeam.id)
        .eq("integration_type", "google_calendar");

      // Only say "Disconnected" when it was.
      if (error) throw error;

      setGcalIntegration(null);
      toast({ title: "Disconnected", description: "Google Calendar has been disconnected. Events already synced will remain." });
    } catch (err) {
      toast({ title: "Couldn't disconnect Google Calendar", description: describeError(err), variant: "destructive" });
    } finally {
      setIsDisconnecting(false);
    }
  };

  const handleSyncNow = async () => {
    if (!currentTeam?.id) return;
    setIsSyncing(true);
    try {
      // Get all bookings that don't have a gcal event ID yet
      const { data: bookings } = await supabase
        .from("bookings")
        .select("id")
        .eq("team_id", currentTeam.id)
        .is("google_calendar_event_id", null)
        .in("status", ["pending", "confirmed"]);

      if (!bookings?.length) {
        toast({ title: "Already synced", description: "All bookings are up to date." });
        setIsSyncing(false);
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      // Fire sync for each unsynced booking
      const promises = bookings.map((b) =>
        fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/gcal-sync`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify({ action: "create", booking_id: b.id, team_id: currentTeam.id }),
        }).catch(() => null)
      );

      // Count what actually went through: a failed request used to be reported as synced.
      const results = await Promise.all(promises);
      const synced = results.filter((res) => res?.ok).length;
      if (synced === 0) {
        toast({
          title: "Sync failed",
          description: "None of the bookings could be sent to Google Calendar. Try again in a moment.",
          variant: "destructive",
        });
      } else if (synced < bookings.length) {
        toast({
          title: "Sync partly complete",
          description: `Synced ${synced} of ${bookings.length} bookings to Google Calendar. Run it again for the rest.`,
        });
      } else {
        toast({ title: "Sync complete", description: `Synced ${synced} booking(s) to Google Calendar.` });
      }
      fetchIntegration();
    } catch (err) {
      toast({ title: "Sync failed", description: describeError(err), variant: "destructive" });
    } finally {
      setIsSyncing(false);
    }
  };

  // One list: each integration is a row (name, state, what it does), with its action at the right.
  return (
    <SettingsSection
      title="Integrations"
      description="Connect other services to Exotiq. Each connection belongs to your team only."
    >
      {/* Google Calendar: the one integration that is connected and disconnected here */}
      <SettingsRow
        label={
          <span className="flex flex-wrap items-center gap-2">
            <span>Google Calendar</span>
            {gcalIntegration ? (
              <Badge variant="success">Connected</Badge>
            ) : (
              <Badge variant="neutral">Not connected</Badge>
            )}
          </span>
        }
        description={
          <>
            <p>
              {gcalIntegration
                ? `Syncing to "${gcalIntegration.config.calendar_name}" (${gcalIntegration.config.connected_email})`
                : "One-way sync: bookings auto-push to a dedicated Google Calendar"}
            </p>
            {gcalIntegration?.last_used_at && (
              <p className="mt-0.5 text-xs tabular-nums">
                Last sync: {formatTeamDateTime(gcalIntegration.last_used_at)}
              </p>
            )}
          </>
        }
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" aria-label="Loading" />
        ) : gcalIntegration ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleSyncNow}
              disabled={isSyncing}
              className="h-10 w-10 lg:h-8 lg:w-8 p-0"
              title="Sync unsynced bookings"
              aria-label="Sync unsynced bookings to Google Calendar"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleDisconnect}
              disabled={isDisconnecting}
              className="h-10 lg:h-8"
            >
              {isDisconnecting ? <Loader2 className="w-4 h-4 animate-spin mr-1" aria-hidden="true" /> : null}
              Disconnect
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            onClick={handleConnect}
            disabled={isConnecting}
            className="h-10 lg:h-8"
          >
            {isConnecting ? (
              <Loader2 className="w-4 h-4 animate-spin mr-2" aria-hidden="true" />
            ) : (
              <ExternalLink className="w-4 h-4 mr-2" aria-hidden="true" />
            )}
            Connect
          </Button>
        )}
      </SettingsRow>

      {/* AI services: always on */}
      <SettingsRow
        label={
          <span className="flex flex-wrap items-center gap-2">
            <span>AI services</span>
            <Badge variant="success">Active</Badge>
          </span>
        }
        description="Powered by Lovable AI for intelligent features"
      />

      {/* Vault eSign: built in */}
      <SettingsRow
        label={
          <span className="flex flex-wrap items-center gap-2">
            <span>Vault eSign</span>
            <Badge variant="success">Active</Badge>
          </span>
        }
        description="Legally binding digital signatures, built in. ESIGN & UETA compliant — captures signature, timestamp, IP address, and a full audit trail on every rental agreement, then delivers the signed PDF to your customer automatically."
      />
    </SettingsSection>
  );
};
