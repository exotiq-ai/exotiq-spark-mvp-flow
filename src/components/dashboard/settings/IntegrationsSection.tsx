import { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  Plug, 
  Check, 
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Calendar,
  FileText,
  Sparkles,
  ShieldCheck,
  Loader2
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useTeam } from "@/contexts/TeamContext";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useSearchParams } from "react-router-dom";
import { describeError } from "@/lib/describeError";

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
      toast({ title: "Google Calendar Connected", description: "Your bookings will now sync automatically." });
      searchParams.delete("gcal");
      setSearchParams(searchParams, { replace: true });
      fetchIntegration();
    } else if (gcalStatus === "error") {
      const reason = searchParams.get("reason") || "unknown";
      toast({ title: "Connection Failed", description: `Google Calendar connection failed: ${reason}`, variant: "destructive" });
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
      toast({ title: "Connection Failed", description: describeError(err), variant: "destructive" });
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
        toast({ title: "Already Synced", description: "All bookings are up to date." });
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
          title: "Sync Failed",
          description: "None of the bookings could be sent to Google Calendar. Try again in a moment.",
          variant: "destructive",
        });
      } else if (synced < bookings.length) {
        toast({
          title: "Sync partly complete",
          description: `Synced ${synced} of ${bookings.length} bookings to Google Calendar. Run it again for the rest.`,
        });
      } else {
        toast({ title: "Sync Complete", description: `Synced ${synced} booking(s) to Google Calendar.` });
      }
      fetchIntegration();
    } catch (err) {
      toast({ title: "Sync Failed", description: describeError(err), variant: "destructive" });
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Overview */}
      <Card className="card-premium p-6">
        <div className="flex items-center space-x-3 mb-4">
          <Plug className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-lg font-semibold">Integrations</h2>
        </div>
        <p className="text-muted-foreground">
          Connect other services to Exotiq. Each connection belongs to your team only.
        </p>
      </Card>

      {/* Google Calendar — Real Integration */}
      <Card className="card-premium p-6">
        <h3 className="text-lg font-semibold mb-4">Calendar & Scheduling</h3>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-lg bg-muted/30">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-lg bg-background border shrink-0">
              <Calendar className="w-5 h-5 text-primary" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="font-medium">Google Calendar</h4>
                {gcalIntegration ? (
                  <Badge className="bg-success/10 text-success border-success/30 hover:bg-success/10">
                    <Check className="w-3 h-3 mr-1" aria-hidden="true" />
                    Connected
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-muted-foreground">Not Connected</Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {gcalIntegration
                  ? `Syncing to "${gcalIntegration.config.calendar_name}" (${gcalIntegration.config.connected_email})`
                  : "One-way sync: bookings auto-push to a dedicated Google Calendar"}
              </p>
              {gcalIntegration?.last_used_at && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  Last sync: {new Date(gcalIntegration.last_used_at).toLocaleString()}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 sm:ml-auto">
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" aria-label="Loading" />
            ) : gcalIntegration ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleSyncNow}
                  disabled={isSyncing}
                  className="h-10 w-10 md:h-8 md:w-8 p-0"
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
                  className="h-10 md:h-8"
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
                className="btn-premium h-10 md:h-8"
              >
                {isConnecting ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-2" aria-hidden="true" />
                ) : (
                  <ExternalLink className="w-4 h-4 mr-2" aria-hidden="true" />
                )}
                Connect
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* AI Services — Active */}
      <Card className="card-premium p-6">
        <h3 className="text-lg font-semibold mb-4">AI & Intelligence</h3>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-lg bg-muted/30">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-background border shrink-0">
              <Sparkles className="w-5 h-5 text-primary" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-medium">AI Services</h4>
                <Badge className="bg-success/10 text-success border-success/30 hover:bg-success/10">
                  <Check className="w-3 h-3 mr-1" aria-hidden="true" />
                  Active
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">Powered by Lovable AI for intelligent features</p>
            </div>
          </div>
        </div>
      </Card>

      {/* Vault eSign — Built-in */}
      <Card className="card-premium p-6">
        <h3 className="text-lg font-semibold mb-4">Documents & Signatures</h3>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-lg bg-muted/30">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-background border shrink-0">
              <ShieldCheck className="w-5 h-5 text-primary" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="font-medium">Vault eSign</h4>
                <Badge className="bg-success/10 text-success border-success/30 hover:bg-success/10">
                  <Check className="w-3 h-3 mr-1" aria-hidden="true" />
                  Active
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Legally binding digital signatures, built in. ESIGN & UETA compliant — captures signature, timestamp, IP address, and a full audit trail on every rental agreement, then delivers the signed PDF to your customer automatically.
              </p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
};
