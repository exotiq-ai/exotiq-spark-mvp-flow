import { useState, useMemo, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { TabsContent } from "@/components/ui/tabs";
import { ModuleTabs } from "@/components/common/ModuleTabs";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { useRealtimeTable } from "@/hooks/useRealtimeTable";
import { useFleet } from "@/contexts/FleetContext";
import { useTeam } from "@/contexts/TeamContext";
import { DocumentUploadDialog } from "@/components/dialogs/DocumentUploadDialog";
import { DamageClaimsSection } from "@/components/dashboard/DamageClaimsSection";
import { PaymentsSection } from "@/components/dashboard/PaymentsSection";
import { VerificationSection } from "@/components/dashboard/VerificationSection";
import { ComplianceStackedBar } from "@/components/charts/ComplianceStackedBar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AskRariQuickAction } from "@/components/common/AskRariQuickAction";
import { useToast } from "@/hooks/use-toast";
import { DocumentPreviewDialog } from "@/components/common/DocumentPreviewDialog";
import { SkeletonModuleBody } from "@/components/ui/skeleton-specialized";
import { AwaitingSignatureBanner } from "@/components/dashboard/AwaitingSignatureBanner";
import { ModuleHeader } from "@/components/dashboard/ModuleHeader";
import { TenantDocumentSigner } from "@/components/signing/TenantDocumentSigner";
import { 
  FileText, 
  AlertTriangle, 
  Upload,
  Eye,
  Download,
  CreditCard,
  UserCheck,
  ChevronDown,
  ChevronUp,
  X,
  Search
} from "lucide-react";

import { EXPIRING_SOON_DAYS, documentRowStatus } from "@/lib/vaultCompliance";
import { formatDay, sentenceCase } from "@/lib/statusLabels";
import { InlineList } from "@/components/common/InlineList";
import { SECTION_CARD, SECTION_CARD_EMPTY, SECTION_CARD_HEADER, SECTION_CARD_INSET, SECTION_CARD_LIST } from "@/lib/homeSurface";
import { cn } from "@/lib/utils";

/** Documents mounted per step; "Show more" adds the next step. */
const DOCUMENT_PAGE_SIZE = 20;

export const VaultEnhanced = () => {
  const { documents, vehicles, uploadDocument, deleteDocument, loading } = useLocationFilteredFleet();
  const { refreshMaintenance } = useFleet();
  const { currentTeam } = useTeam();
  const { toast } = useToast();

  useRealtimeTable('maintenance_schedules', {
    teamId: currentTeam?.id,
    onUpdate: refreshMaintenance,
    enabled: !loading,
  });

  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState("documents");
  const [showUploadDialog, setShowUploadDialog] = useState(false);
  const [alertDismissed, setAlertDismissed] = useState(false);
  const [alertExpanded, setAlertExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [previewDoc, setPreviewDoc] = useState<{ url: string; name: string } | null>(null);
  const [signDocId, setSignDocId] = useState<string | null>(null);
  const [docsShown, setDocsShown] = useState(DOCUMENT_PAGE_SIZE);
  // While a signature request is waiting, "Review and sign" is the one filled button; Upload steps down.
  const [signaturePending, setSignaturePending] = useState(false);

  // Deep-link: ?sign=<tenantDocId> opens the signing ceremony
  useEffect(() => {
    const id = searchParams.get('sign');
    if (id) {
      setSignDocId(id);
      const next = new URLSearchParams(searchParams);
      next.delete('sign');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // The open tab lives in the address as ?tab=<id>; the shared tab bar reads and writes it, and still
  // honours the older ?view=<id> links (`urlAliases` below). The one thing left to do here is the
  // legacy name ?view=damage, which is the Claims tab.
  useEffect(() => {
    if (searchParams.get('view') !== 'damage') return;
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    next.set('tab', 'claims');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // Calculate urgent alert from real documents
  const urgentAlert = useMemo(() => {
    const now = new Date();
    const soonThreshold = new Date(now.getTime() + EXPIRING_SOON_DAYS * 24 * 60 * 60 * 1000);
    
    const expiringDocs = (documents || [])
      .filter(d => {
        if (!d.expires_at) return false;
        const expiry = new Date(d.expires_at);
        return expiry > now && expiry <= soonThreshold;
      })
      .sort((a, b) => new Date(a.expires_at!).getTime() - new Date(b.expires_at!).getTime());

    if (expiringDocs.length === 0) return null;

    const doc = expiringDocs[0];
    const daysLeft = Math.ceil((new Date(doc.expires_at!).getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    
    const vehicle = vehicles?.find(v => v.id === doc.vehicle_id);
    const vehicleName = vehicle ? `${vehicle.year || ''} ${vehicle.make || ''} ${vehicle.model || ''}`.trim() : null;

    return {
      title: `${sentenceCase(doc.type) || 'Document'} expiring soon`,
      document: doc.name,
      vehicle: vehicleName,
      daysLeft,
      priority: daysLeft <= 7 ? "high" : "medium"
    };
  }, [documents, vehicles]);

  // Filter documents by search
  // Every matching document; the list mounts DOCUMENT_PAGE_SIZE at a time and says how many there are.
  const filteredDocuments = useMemo(() => {
    const docs = Array.isArray(documents) ? documents : [];
    if (!searchQuery.trim()) return docs;
    
    const q = searchQuery.toLowerCase();
    return docs.filter(d =>
      d.name?.toLowerCase().includes(q) ||
      d.type?.toLowerCase().includes(q) ||
      (d as any).doc_ref?.toLowerCase().includes(q) ||
      (d as any).signed_by_name?.toLowerCase().includes(q) ||
      (d as any).booking_id?.toLowerCase().includes(q)
    );
  }, [documents, searchQuery]);

  useEffect(() => { setDocsShown(DOCUMENT_PAGE_SIZE); }, [searchQuery]);
  const shownDocuments = filteredDocuments.slice(0, docsShown);
  const now = new Date();
  const documentsLeft = filteredDocuments.length - shownDocuments.length;

  const handleDownload = async (doc: any) => {
    if (!doc.file_url) {
      toast({ title: "No file available", variant: "destructive" });
      return;
    }
    try {
      const response = await fetch(doc.file_url);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = doc.name || "document";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch {
      toast({ title: "Download failed", description: "Try opening in a new tab instead.", variant: "destructive" });
    }
  };

  const handleView = (doc: any) => {
    if (doc.file_url) {
      setPreviewDoc({ url: doc.file_url, name: doc.name || "Document" });
    } else {
      toast({ title: "No file available", variant: "destructive" });
    }
  };

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <ModuleHeader title="Vault" />
        {/* The loaded Documents tab has no summary figures: tab bar, then rows. */}
        <SkeletonModuleBody figures={0} rows={6} />
      </div>
    );
  }

  return (
    <>
      <DocumentPreviewDialog
        open={!!previewDoc}
        onOpenChange={(open) => !open && setPreviewDoc(null)}
        documentUrl={previewDoc?.url ?? null}
        documentName={previewDoc?.name ?? ""}
      />

      <DocumentUploadDialog
        open={showUploadDialog}
        onOpenChange={setShowUploadDialog}
        onSubmit={uploadDocument}
      />

      {signDocId && (
        <TenantDocumentSigner
          documentId={signDocId}
          open={!!signDocId}
          onOpenChange={(v) => { if (!v) setSignDocId(null); }}
          onSigned={() => setSignDocId(null)}
        />
      )}

      <div className="space-y-4">
      {/* One visible page title, the same in every module. */}
      <ModuleHeader title="Vault" />

      <ModuleTabs
        tabs={[
          // Phone labels are the desktop names, shortened but never renamed.
          { id: "documents", label: "Documents", shortLabel: "Documents", icon: FileText },
          { id: "payments", label: "Payments", shortLabel: "Payments", icon: CreditCard },
          { id: "verification", label: "Verification", shortLabel: "Verify", icon: UserCheck },
          { id: "claims", label: "Claims", shortLabel: "Claims", icon: AlertTriangle },
        ]}
        defaultValue="documents"
        value={activeTab}
        onValueChange={setActiveTab}
        urlAliases={["view"]}
        data-tour="vault-tabs"
      >
        <TabsContent value="documents" className="space-y-4 sm:space-y-6">
      <AwaitingSignatureBanner onPendingChange={setSignaturePending} />

      {/* Compact Urgent Alert */}
      {urgentAlert && !alertDismissed && (
        <Collapsible open={alertExpanded} onOpenChange={setAlertExpanded}>
          <Card variant="flat" className="border-warning/40 bg-warning/5 overflow-hidden">
            <div className="flex items-center justify-between gap-1 pr-2">
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-3 p-3 text-left hover:bg-muted/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <AlertTriangle className="h-4 w-4 flex-shrink-0 text-warning-text" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm truncate">{urgentAlert.title}</span>
                      <span className={`text-xs font-semibold tabular-nums whitespace-nowrap ${urgentAlert.priority === "high" ? "text-destructive-text" : "text-warning-text"}`}>
                        {urgentAlert.daysLeft}d left
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">{urgentAlert.document}</p>
                  </div>
                  {alertExpanded ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
                  )}
                </button>
              </CollapsibleTrigger>
              <Button
                variant="ghost"
                size="icon"
                className="h-10 w-10 flex-shrink-0 lg:h-8 lg:w-8"
                aria-label="Dismiss this alert"
                onClick={() => setAlertDismissed(true)}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
            <CollapsibleContent>
              <div className="px-3 pb-3 pt-0 space-y-3">
                {urgentAlert.vehicle && (
                  <div className="text-xs text-muted-foreground">
                    Vehicle: {urgentAlert.vehicle}
                  </div>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="min-h-10 text-xs lg:min-h-8"
                  onClick={() => setShowUploadDialog(true)}
                >
                  <Upload className="w-3 h-3 mr-1.5" aria-hidden="true" />
                  Upload the renewal
                </Button>
              </div>
            </CollapsibleContent>
          </Card>
        </Collapsible>
      )}

      {/* Compliance: one block, one score (src/lib/vaultCompliance.ts) */}
      <div data-tour="compliance-overview">
        <ComplianceStackedBar onUpload={() => setShowUploadDialog(true)} />
      </div>

      {/* Documents: one card. Its header holds the title, the count, Upload and the search; the documents are
          hairline rows on the card's inset (round 16, cards). */}
      <section aria-labelledby="vault-documents-heading" className={SECTION_CARD}>
        <div className={cn(SECTION_CARD_HEADER, "items-center justify-between gap-3")}>
          {/* The count beside the heading, not inside it. */}
          <div className="flex items-baseline gap-2">
            <h2 id="vault-documents-heading" className="text-lg font-semibold">Documents</h2>
            {filteredDocuments.length > 0 && (
              <span className="text-sm text-muted-foreground tabular-nums">
                {documentsLeft > 0 ? `${shownDocuments.length} of ${filteredDocuments.length}` : filteredDocuments.length}
              </span>
            )}
          </div>
          <Button
            variant={signaturePending ? "outline" : "default"}
            className="min-h-10 lg:min-h-9"
            onClick={() => setShowUploadDialog(true)}
          >
            <Upload className="w-4 h-4 mr-2" aria-hidden="true" />
            Upload
          </Button>

          {/* Search: the header's second line, the full width of the card. */}
          <div className="relative basis-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <Input
              aria-label="Search documents by name, type, doc ref or signer"
              placeholder="Search documents"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>

        {filteredDocuments.length === 0 ? (
          // An empty card keeps its header; one muted line says why (Upload is in the header).
          <p className={SECTION_CARD_EMPTY}>
            {searchQuery
              ? "No documents match your search. Try a different search term."
              : "No documents yet. Upload your first document to track insurance, registration, inspections, and compliance."}
          </p>
        ) : (
          <>
          <ul className={SECTION_CARD_LIST}>
            {shownDocuments.map((row) => {
              // Signing fields are on the row but not yet in the generated document type.
              const doc = row as typeof row & {
                signed_at?: string | null;
                signed_by_name?: string | null;
                doc_ref?: string | null;
                is_default?: boolean | null;
              };
              // Badge and date line from one dated rule, the one the compliance block above counts with.
              const { badge: status, dateLine } = documentRowStatus(doc, now);
              return (
                // Phone: the name gets the full width and two lines; the status and the two actions sit on
                // their own row underneath. From sm they move back beside the name.
                <li key={doc.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 py-3 sm:flex-nowrap", SECTION_CARD_INSET)}>
                  <FileText className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" aria-hidden="true" />
                  <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                    {/* The name has the full width: "Default" is on the detail line, so a long file name with no
                        spaces no longer breaks one letter from its end beside it (round 5, sonnet-B R5-5). */}
                    <p className="row-title line-clamp-2 min-w-0 text-sm [overflow-wrap:anywhere] sm:line-clamp-1">{doc.name}</p>
                    <InlineList
                      className="text-xs text-muted-foreground"
                      items={[
                        doc.is_default && <span className="font-medium text-foreground">Default</span>,
                        doc.doc_ref && <span className="font-mono">{doc.doc_ref}</span>,
                        doc.type && sentenceCase(doc.type),
                        <span className="tabular-nums">{formatDay(doc.created_at, "No date")}</span>,
                        doc.signed_by_name && `Signed by ${doc.signed_by_name}`,
                      ]}
                    />
                    <p
                      className={`mt-0.5 text-xs tabular-nums ${status.variant === "destructive" ? "text-destructive-text" : "text-muted-foreground"}`}
                    >
                      {dateLine}
                    </p>
                  </div>
                  <Badge variant={status.variant} className="flex-shrink-0 whitespace-nowrap text-xs">
                    {status.label}
                  </Badge>
                  <div className="ml-auto flex shrink-0 sm:ml-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-10 w-10 lg:h-8 lg:w-8 p-0"
                      aria-label={`View ${doc.name || "document"}`}
                      onClick={() => handleView(doc)}
                    >
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-10 w-10 lg:h-8 lg:w-8 p-0"
                      aria-label={`Download ${doc.name || "document"}`}
                      onClick={() => handleDownload(doc)}
                    >
                      <Download className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
          {documentsLeft > 0 && (
            <div className={cn("flex justify-center border-t border-border/60 py-3", SECTION_CARD_INSET)}>
              <Button variant="outline" className="min-h-10" onClick={() => setDocsShown((n) => n + DOCUMENT_PAGE_SIZE)}>
                Show {Math.min(DOCUMENT_PAGE_SIZE, documentsLeft)} more
                <span className="ml-1 font-normal text-muted-foreground tabular-nums">({documentsLeft} left)</span>
              </Button>
            </div>
          )}
          </>
        )}
      </section>
        </TabsContent>

        <TabsContent value="payments">
          <PaymentsSection />
        </TabsContent>

        <TabsContent value="verification">
          <VerificationSection />
        </TabsContent>

        <TabsContent value="claims">
          <DamageClaimsSection />
        </TabsContent>
      </ModuleTabs>
      </div>
    </>
  );
};

export default VaultEnhanced;
