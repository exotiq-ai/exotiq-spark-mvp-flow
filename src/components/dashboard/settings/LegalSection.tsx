import { useEffect, useState } from "react";
import { SettingsBlock, SettingsSection } from "./SettingsSection";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Loader2, Download, AlertCircle, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/contexts/TeamContext";
import { useToast } from "@/hooks/use-toast";
import {
  LEGAL_DOCS,
  SMS_CONSENT_STATEMENT,
  buildDocumentsPayload,
  type LegalDocType,
} from "@/lib/legal/versions";
import { featureFlags } from "@/lib/featureFlags";
import { describeError } from "@/lib/describeError";
import { describeFunctionError } from "@/lib/functionError";
import { canOfferAccept, legalDocumentLabel, legalLoadPhase, legalRowState } from "@/lib/legalAcceptanceState";
import { Skeleton } from "@/components/ui/skeleton";
import { formatTeamDateTime } from "@/lib/teamDateTime";
import { humanizeKey } from "@/lib/teamHubLabels";
import { ComplianceSection } from "./ComplianceSection";

interface AcceptanceRow {
  id: string;
  accepted_at: string;
  event_type: string;
  consent_statement: string;
  documents_accepted: Array<{
    document_type: LegalDocType;
    version: string;
    url?: string;
    effective_date?: string;
    content_hash?: string;
  }>;
  ip_address: string | null;
  user_agent: string | null;
  page_url: string | null;
}

const DPA_CONSENT_STATEMENT =
  "On behalf of my organization, I execute and agree to the Exotiq Data Processing Agreement, including its sub-processor list and security commitments.";

const PER_DOC_CONSENT_STATEMENT: Record<LegalDocType, string> = {
  terms:
    "I have read and agree to the Exotiq Terms and Conditions. I represent that I am authorized to bind my organization to these terms.",
  privacy:
    "I acknowledge the Exotiq Privacy Policy and how my organization's data is processed.",
  aup: "On behalf of my organization, I agree to the Exotiq Acceptable Use Policy.",
  dpa: DPA_CONSENT_STATEMENT,
  sms: SMS_CONSENT_STATEMENT,
  cookies: "I acknowledge the Exotiq Cookie Policy.",
  dmca: "I acknowledge the Exotiq DMCA and Copyright Policy.",
  transfer_addendum:
    "On behalf of my organization, I execute the International Data Transfer Addendum (SCCs / UK IDTA) for transfers of personal data outside the EEA/UK.",
};

export const LegalSection = () => {
  const { user } = useAuth();
  const { currentTeam, userRole } = useTeam();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<AcceptanceRow[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dpaAgreed, setDpaAgreed] = useState(false);
  const [submittingDpa, setSubmittingDpa] = useState(false);

  // Inline per-row acceptance state
  const [acceptDocType, setAcceptDocType] = useState<LegalDocType | null>(null);
  const [acceptAgreed, setAcceptAgreed] = useState(false);
  const [submittingAccept, setSubmittingAccept] = useState(false);

  const canAcceptForTeam = userRole === "owner" || userRole === "admin";
  const canExecuteDpa = canAcceptForTeam;

  const load = async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from("terms_acceptances")
      .select(
        "id, accepted_at, event_type, consent_statement, documents_accepted, ip_address, user_agent, page_url"
      )
      .eq("user_id", user.id)
      .order("accepted_at", { ascending: false })
      .limit(200);
    if (error) {
      console.error("Failed to load acceptances", error);
      // Shown inline (with Retry) in place of the rows: a failed load must never read as "Not yet accepted".
      setLoadError(describeError(error));
    } else {
      setRows((data ?? []) as unknown as AcceptanceRow[]);
      setHasLoaded(true);
      setLoadError(null);
    }
    setLoading(false);
  };

  const phase = legalLoadPhase({ loading, hasLoaded, loadFailed: loadError !== null });

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Latest accepted version per doc, for the "current acceptance" summary
  const currentByDoc = new Map<LegalDocType, { version: string; accepted_at: string }>();
  for (const r of rows) {
    for (const d of r.documents_accepted ?? []) {
      if (!currentByDoc.has(d.document_type)) {
        currentByDoc.set(d.document_type, { version: d.version, accepted_at: r.accepted_at });
      }
    }
  }

  const dpaState = legalRowState({
    phase,
    acceptedVersion: currentByDoc.get("dpa")?.version,
    currentVersion: LEGAL_DOCS.dpa.version,
  });
  const dpaAccepted = dpaState === "accepted";

  const loadErrorNotice = (
    <div role="alert" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2 text-sm">
        <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-destructive-text" aria-hidden="true" />
        <p>
          Couldn't load your acceptance record.{" "}
          <span className="text-muted-foreground">{loadError}</span>
        </p>
      </div>
      <Button variant="outline" size="sm" className="shrink-0 self-start" onClick={load} disabled={loading}>
        {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" /> : null}
        Retry
      </Button>
    </div>
  );

  const handleAcceptDpa = async () => {
    if (!dpaAgreed || submittingDpa) return;
    setSubmittingDpa(true);
    try {
      const { error } = await supabase.functions.invoke("record-terms-acceptance", {
        body: {
          team_id: currentTeam?.id ?? null,
          event_type: "order_form",
          documents: buildDocumentsPayload(["dpa"]),
          consent_statement: DPA_CONSENT_STATEMENT,
          acceptance_method: "checkbox_click",
          page_url: window.location.href,
          is_authorized_representative: true,
        },
      });
      if (error) throw error;
      toast({ title: "Data Processing Agreement executed", description: "A record has been added to your legal history." });
      setDpaAgreed(false);
      await load();
    } catch (e) {
      console.error(e);
      toast({ title: "Could not record DPA acceptance", description: await describeFunctionError(e), variant: "destructive" });
    } finally {
      setSubmittingDpa(false);
    }
  };

  const openAcceptDialog = (docType: LegalDocType) => {
    setAcceptDocType(docType);
    setAcceptAgreed(false);
  };

  const closeAcceptDialog = () => {
    if (submittingAccept) return;
    setAcceptDocType(null);
    setAcceptAgreed(false);
  };

  const handleAcceptDoc = async () => {
    if (!acceptDocType || !acceptAgreed || submittingAccept) return;
    setSubmittingAccept(true);
    try {
      const eventType = acceptDocType === "dpa" ? "order_form" : "terms_update";
      const { error } = await supabase.functions.invoke("record-terms-acceptance", {
        body: {
          team_id: currentTeam?.id ?? null,
          event_type: eventType,
          documents: buildDocumentsPayload([acceptDocType]),
          consent_statement: PER_DOC_CONSENT_STATEMENT[acceptDocType],
          acceptance_method: "checkbox_click",
          page_url: window.location.href,
          is_authorized_representative: true,
        },
      });
      if (error) throw error;
      toast({
        title: `${LEGAL_DOCS[acceptDocType].label} accepted`,
        description: "A record has been added to your legal history.",
      });
      setAcceptDocType(null);
      setAcceptAgreed(false);
      await load();
    } catch (e) {
      console.error(e);
      toast({ title: "Could not record acceptance", description: await describeFunctionError(e), variant: "destructive" });
    } finally {
      setSubmittingAccept(false);
    }
  };

  const handleExport = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      user_id: user?.id,
      user_email: user?.email,
      team_id: currentTeam?.id ?? null,
      acceptance_count: rows.length,
      acceptances: rows,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `exotiq-legal-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const activeDoc = acceptDocType ? LEGAL_DOCS[acceptDocType] : null;

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-8">
        {/* Current published versions */}
        <SettingsSection
          title="Current policies"
          description={
            <>
              The versions of exotiq's legal documents currently in force.
              {canAcceptForTeam
                ? " As an account owner or admin, you can accept any policy on behalf of your organization."
                : ""}
            </>
          }
        >
          {phase === "error" && <SettingsBlock className="py-4">{loadErrorNotice}</SettingsBlock>}
          <ul className="divide-y divide-border" aria-busy={phase === "loading"}>
            {(Object.keys(LEGAL_DOCS) as LegalDocType[]).map((t) => {
              const doc = LEGAL_DOCS[t];
              const status = legalRowState({
                phase,
                acceptedVersion: currentByDoc.get(t)?.version,
                currentVersion: doc.version,
              });
              return (
                // The status sits at the right of every row, whatever the length of the title (the title wraps
                // instead of pushing the badge onto a line of its own), so it reads as one column.
                <li key={t} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <a
                      href={doc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="link-hit text-sm font-medium text-primary-text underline-offset-2 hover:underline"
                    >
                      {/* Looks like a link without a hover (touch): link colour and the same external-link mark
                          as the accept dialog's "Open full document". Inline, so the mark follows the last word. */}
                      {doc.label}
                      <ExternalLink className="ml-1 inline-block h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      v{doc.version} · Effective {doc.effectiveDate}
                      {doc.lastUpdated && doc.lastUpdated !== doc.effectiveDate
                        ? ` · Updated ${doc.lastUpdated}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {status === "loading" ? (
                      <Skeleton className="h-5 w-24 rounded-full" />
                    ) : status === "error" ? null : status === "accepted" ? (
                      <Badge variant="success">Accepted</Badge>
                    ) : status === "older" ? (
                      <Badge variant="warning">Older version on file</Badge>
                    ) : (
                      <Badge variant="neutral">Not yet accepted</Badge>
                    )}
                    {canOfferAccept(status) && (
                      canAcceptForTeam ? (
                        <Button size="sm" variant="outline" onClick={() => openAcceptDialog(t)}>
                          {status === "older" ? "Accept update" : "Accept"}
                        </Button>
                      ) : (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="text-xs text-muted-foreground">
                              Owner/admin only
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>
                            Only an account owner or admin can accept on behalf of your organization.
                          </TooltipContent>
                        </Tooltip>
                      )
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </SettingsSection>

        {/* DPA execution */}
        <SettingsSection
          title="Data Processing Agreement"
          description="Required for organizations processing personal data of EU/UK residents (GDPR Article 28). Optional otherwise."
        >
          <SettingsBlock className="space-y-3 py-4">
            {dpaState === "loading" ? (
              <Skeleton className="h-10 w-full" />
            ) : dpaState === "error" ? (
              <p className="text-sm text-muted-foreground">
                Shown once your acceptance record has loaded.
              </p>
            ) : dpaAccepted ? (
              <p className="text-sm">
                Your organization has executed the current DPA (v{LEGAL_DOCS.dpa.version}).
              </p>
            ) : canExecuteDpa ? (
              <>
                <label className="flex items-start gap-2 text-sm">
                  <Checkbox
                    checked={dpaAgreed}
                    onCheckedChange={(v) => setDpaAgreed(v === true)}
                    className="mt-0.5"
                  />
                  <span>{DPA_CONSENT_STATEMENT}</span>
                </label>
                <Button onClick={handleAcceptDpa} disabled={!dpaAgreed || submittingDpa}>
                  {submittingDpa ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
                      Recording…
                    </>
                  ) : (
                    "Execute DPA"
                  )}
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Only an account owner or admin can execute the DPA on behalf of your organization.
              </p>
            )}
          </SettingsBlock>
        </SettingsSection>

        {/* History + export */}
        <SettingsSection
          title="Acceptance history"
          description="Tamper-evident record of every agreement you've accepted on this account."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={phase !== "ready" || rows.length === 0}
            >
              <Download className="h-4 w-4 mr-2" aria-hidden="true" />
              Download record
            </Button>
          }
        >
          {phase === "loading" ? (
            // The same flat skeleton rows as the lists above: one loading style on the page.
            <ul className="divide-y divide-border" aria-busy="true" aria-label="Loading acceptance history" data-testid="acceptance-history-loading">
              {[0, 1].map((i) => (
                <li key={i} className="space-y-2 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-28" />
                  </div>
                  <Skeleton className="h-3 w-48" />
                </li>
              ))}
            </ul>
          ) : phase === "error" ? (
            <SettingsBlock className="py-4 text-sm text-muted-foreground">
              Shown once your acceptance record has loaded. Use Retry above.
            </SettingsBlock>
          ) : rows.length === 0 ? (
            <SettingsBlock className="py-4 text-sm text-muted-foreground">No acceptances on file yet.</SettingsBlock>
          ) : (
            <ul className="divide-y divide-border">
              {rows.map((r) => (
                <li key={r.id} className="py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-medium">{humanizeKey(r.event_type)}</span>
                    <time dateTime={r.accepted_at} className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {formatTeamDateTime(r.accepted_at)}
                    </time>
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {(r.documents_accepted ?? []).map((d, i) => (
                      <div key={i} className="text-xs text-muted-foreground tabular-nums">
                        {/* The document's name, as the list above gives it; never the database key ("Aup"). */}
                        <span className="font-medium text-foreground">{legalDocumentLabel(d.document_type)}</span>
                        {" "}· <span className="whitespace-nowrap">v{d.version}</span>
                      </div>
                    ))}
                  </div>
                  {r.ip_address && (
                    <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                      IP {r.ip_address}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SettingsSection>

        {featureFlags.complianceEuUk && <ComplianceSection />}

        {/* Per-document accept dialog */}
        <Dialog open={acceptDocType !== null} onOpenChange={(open) => { if (!open) closeAcceptDialog(); }}>
          <DialogContent className="max-w-md">
            {activeDoc && acceptDocType && (
              <>
                <DialogHeader>
                  <DialogTitle>Accept {activeDoc.label}</DialogTitle>
                  <DialogDescription>
                    v{activeDoc.version} · Effective {activeDoc.effectiveDate}
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-3">
                  <a
                    href={activeDoc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="link-hit inline-flex items-center gap-1 text-sm text-primary-text hover:underline"
                  >
                    Open full document
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>

                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox
                      checked={acceptAgreed}
                      onCheckedChange={(v) => setAcceptAgreed(v === true)}
                      className="mt-0.5"
                    />
                    <span>{PER_DOC_CONSENT_STATEMENT[acceptDocType]}</span>
                  </label>
                </div>

                <DialogFooter>
                  <Button variant="outline" onClick={closeAcceptDialog} disabled={submittingAccept}>
                    Cancel
                  </Button>
                  <Button onClick={handleAcceptDoc} disabled={!acceptAgreed || submittingAccept}>
                    {submittingAccept ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Recording…
                      </>
                    ) : (
                      "Accept"
                    )}
                  </Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
};

export default LegalSection;
