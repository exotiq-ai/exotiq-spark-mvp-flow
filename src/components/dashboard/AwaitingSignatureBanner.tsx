import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/contexts/TeamContext";
import { featureFlags } from "@/lib/featureFlags";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ShieldCheck } from "lucide-react";

interface PendingDoc {
  id: string;
  doc_ref: string | null;
  title: string;
  sent_at: string;
}

/**
 * Persistent banner shown at the top of the dashboard whenever this team has
 * one or more tenant_documents in 'sent' or 'viewed' status. Owners/admins
 * only — others see nothing (they can't sign anyway).
 */
export const AwaitingSignatureBanner = ({ onPendingChange }: { onPendingChange?: (pending: boolean) => void } = {}) => {
  const { user } = useAuth();
  const { currentTeam, userRole } = useTeam();
  const [docs, setDocs] = useState<PendingDoc[]>([]);
  const canSign = userRole === "owner" || userRole === "admin";

  const load = useCallback(async () => {
    if (!user || !currentTeam?.id || !canSign) return;
    const { data, error } = await supabase
      .from("tenant_documents")
      .select("id, doc_ref, title, sent_at")
      .eq("team_id", currentTeam.id)
      .in("status", ["sent", "viewed"])
      .order("sent_at", { ascending: true });
    if (!error) setDocs((data ?? []) as PendingDoc[]);
  }, [user, currentTeam?.id, canSign]);

  useEffect(() => { load(); }, [load]);

  // Realtime: refresh when a new document lands or one is signed/voided.
  useEffect(() => {
    if (!currentTeam?.id) return;
    const channel = supabase
      .channel(`tenant_documents_${currentTeam.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tenant_documents", filter: `team_id=eq.${currentTeam.id}` },
        () => load()
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [currentTeam?.id, load]);

  // Tells the page whether this banner's filled "Review and sign" is showing, so the page keeps one primary.
  const showing = featureFlags.tenantEsignature && canSign && docs.length > 0;
  useEffect(() => { onPendingChange?.(showing); }, [showing, onPendingChange]);

  if (!featureFlags.tenantEsignature) return null;
  if (!canSign || docs.length === 0) return null;

  const first = docs[0];
  const more = docs.length - 1;

  return (
    <Alert className="border-primary/30 bg-primary/5 shadow-none">
      <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
      {/* Stacked under sm: beside the button the sentence was squeezed into a ~150px column. */}
      <AlertDescription className="flex flex-col gap-3 w-full sm:flex-row sm:items-center sm:justify-between">
        <span className="text-sm">
          Exotiq sent <span className="font-medium">{first.title}</span>{" "}
          <span className="text-muted-foreground font-mono text-xs">
            ({first.doc_ref})
          </span>{" "}
          for your signature
          {more > 0 && (
            <span className="text-muted-foreground"> · +{more} more</span>
          )}
          .
        </span>
        <Button asChild size="sm" className="min-h-10 w-full shrink-0 sm:w-auto lg:min-h-9">
          <Link to={`/dashboard/vault?sign=${first.id}`}>Review and sign</Link>
        </Button>
      </AlertDescription>
    </Alert>
  );
};

export default AwaitingSignatureBanner;
