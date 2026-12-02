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
import { SkeletonCard, SkeletonMetric } from "@/components/ui/skeleton-card";
import { EmptyState } from "@/components/common/EmptyState";
import { AwaitingSignatureBanner } from "@/components/dashboard/AwaitingSignatureBanner";
import { TenantDocumentSigner } from "@/components/signing/TenantDocumentSigner";
import { 
  FileText, 
  AlertTriangle, 
  Upload,
  Eye,
  Download,
  Calendar,
  CreditCard,
  UserCheck,
  ChevronDown,
  ChevronUp,
  X,
  Search
} from "lucide-react";

import { EXPIRING_SOON_DAYS } from "@/lib/vaultCompliance";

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

  // Deep-link: read view param to auto-select tab
  useEffect(() => {
    const view = searchParams.get('view');
    if (view === 'claims' || view === 'damage') {
      setActiveTab('claims');
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('view');
      setSearchParams(newParams, { replace: true });
    } else if (view === 'payments') {
      setActiveTab('payments');
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('view');
      setSearchParams(newParams, { replace: true });
    } else if (view === 'verification') {
      setActiveTab('verification');
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('view');
      setSearchParams(newParams, { replace: true });
    }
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
      title: `${doc.type || 'Document'} Expiring Soon`,
      document: doc.name,
      vehicle: vehicleName,
      daysLeft,
      priority: daysLeft <= 7 ? "high" : "medium"
    };
  }, [documents, vehicles]);

  // Filter documents by search
  const filteredDocuments = useMemo(() => {
    const docs = Array.isArray(documents) ? documents : [];
    if (!searchQuery.trim()) return docs.slice(0, 20);
    
    const q = searchQuery.toLowerCase();
    return docs.filter(d =>
      d.name?.toLowerCase().includes(q) ||
      d.type?.toLowerCase().includes(q) ||
      (d as any).doc_ref?.toLowerCase().includes(q) ||
      (d as any).signed_by_name?.toLowerCase().includes(q) ||
      (d as any).booking_id?.toLowerCase().includes(q)
    ).slice(0, 20);
  }, [documents, searchQuery]);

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

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  if (loading) {
    return (
      <div className="space-y-4 sm:space-y-6">
        <div className="h-12 bg-muted/50 rounded-lg animate-pulse" />
        <SkeletonCard />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-6">
          <SkeletonMetric />
          <SkeletonMetric />
          <SkeletonMetric />
          <SkeletonMetric />
        </div>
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

      {/* The page heading for screen readers and the heading outline; the tab bar is the visible title. */}
      <h1 className="sr-only">Vault</h1>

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
        data-tour="vault-tabs"
      >
        <TabsContent value="documents" className="space-y-4 sm:space-y-6">
      <AwaitingSignatureBanner />

      {/* Compact Urgent Alert */}
      {urgentAlert && !alertDismissed && (
        <Collapsible open={alertExpanded} onOpenChange={setAlertExpanded}>
          <Card className="border-warning/40 bg-warning/5 overflow-hidden">
            <div className="flex items-center justify-between gap-1 pr-2">
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-3 p-3 text-left hover:bg-muted/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <div className="p-1.5 bg-warning/20 rounded-lg flex-shrink-0">
                    <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm truncate">{urgentAlert.title}</span>
                      <Badge variant="destructive" className="text-xs px-1.5 py-0 whitespace-nowrap">
                        {urgentAlert.daysLeft}d left
                      </Badge>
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
                className="h-10 w-10 flex-shrink-0 sm:h-8 sm:w-8"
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
                  className="min-h-10 text-xs sm:min-h-8"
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

      {/* Documents List */}
      <Card className="card-premium p-4 sm:p-6">
        <div className="flex items-center justify-between mb-4 sm:mb-6 gap-2">
          <h2 className="text-lg sm:text-xl font-semibold">Documents</h2>
          <Button 
            className="btn-premium hover-scale min-h-10 text-xs sm:text-sm px-3 sm:px-4"
            onClick={() => setShowUploadDialog(true)}
          >
            <Upload className="w-3.5 h-3.5 sm:w-4 sm:h-4 mr-1.5 sm:mr-2" aria-hidden="true" />
            Upload
          </Button>
        </div>

        {/* Search */}
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <Input
            aria-label="Search documents"
            placeholder="Search by name, type, doc ref, signer..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        
        <div className="space-y-3 sm:space-y-4">
          {filteredDocuments.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-12 w-12 sm:h-16 sm:w-16" aria-hidden="true" />}
              title={searchQuery ? "No documents match your search" : "No documents yet"}
              description={searchQuery ? "Try a different search term." : "Upload your first document to track insurance, registration, inspections, and compliance."}
              action={!searchQuery ? {
                label: "Upload Document",
                onClick: () => setShowUploadDialog(true)
              } : undefined}
            />
          ) : (
            filteredDocuments.map((doc) => (
            <div key={doc.id} className="p-3 sm:p-4 rounded-lg sm:rounded-xl bg-muted/30 border border-primary/10">
              <div className="flex items-start justify-between gap-2 mb-2 sm:mb-3">
                <div className="flex items-start gap-2 sm:gap-3 min-w-0 flex-1">
                  <div className="p-1.5 sm:p-2 bg-primary/10 rounded-lg flex-shrink-0">
                    <FileText className="w-4 h-4 sm:w-5 sm:h-5 text-primary" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-sm sm:text-base truncate">{doc.name}</h3>
                      {(doc as any).is_default && (
                        <Badge variant="secondary" className="text-xs px-1.5 py-0 flex-shrink-0">Default</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {(doc as any).doc_ref && <span className="font-mono">{(doc as any).doc_ref} • </span>}
                      {doc.type?.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())} • {formatDate(doc.created_at)}
                      {(doc as any).signed_by_name && ` • Signed by ${(doc as any).signed_by_name}`}
                    </p>
                  </div>
                </div>
                <Badge className={`text-xs flex-shrink-0 whitespace-nowrap ${
                  (doc as any).signed_at ? 'bg-primary/10 text-primary' :
                  doc.status === 'active' ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning-tinted'
                }`}>
                  {(doc as any).signed_at ? 'Signed' : doc.status}
                </Badge>
              </div>
              
              <div className="flex items-center justify-between">
                <div className="flex items-center text-xs text-muted-foreground">
                  {(doc as any).signed_at ? (
                    <>
                      <Calendar className="w-3 h-3 mr-1" aria-hidden="true" />
                      Signed: {formatDate((doc as any).signed_at)}
                    </>
                  ) : (
                    <>
                      <Calendar className="w-3 h-3 mr-1" aria-hidden="true" />
                      Expires: {formatDate(doc.expires_at)}
                    </>
                  )}
                </div>
                <div className="flex">
                  <Button 
                    size="sm" 
                    variant="ghost"
                    className="h-10 w-10 sm:h-8 sm:w-8 p-0"
                    aria-label={`View ${doc.name || "document"}`}
                    onClick={() => handleView(doc)}
                  >
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  </Button>
                  <Button 
                    size="sm" 
                    variant="ghost"
                    className="h-10 w-10 sm:h-8 sm:w-8 p-0"
                    aria-label={`Download ${doc.name || "document"}`}
                    onClick={() => handleDownload(doc)}
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          ))
          )}
        </div>
      </Card>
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
    </>
  );
};

export default VaultEnhanced;
