import { useEffect, useMemo, useState } from "react";
import { SettingsBlock, SettingsSection } from "./SettingsSection";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, Download, AlertTriangle } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { useToast } from "@/hooks/use-toast";
import {
  RetentionSweepsPanel,
  DsrRequestsPanel,
  AccessLogPanel,
} from "./ComplianceOpsPanels";
import { ErasurePanel } from "@/components/compliance/ErasurePanel";
import { EuRepresentativeForm } from "@/components/compliance/EuRepresentativeForm";

interface SubProcessorRow {
  id: string;
  name: string;
  purpose: string;
  region: string;
  transfer_mechanism: string | null;
  dpa_url: string | null;
  privacy_policy_url: string | null;
  status: string;
}

interface InventoryRow {
  id: string;
  entity: string;
  field: string;
  category: string;
  description: string | null;
  lawful_basis: string;
  retention_days: number | null;
  sub_processor_names: string[];
  never_transfer: boolean;
}

const JURISDICTION_OPTIONS = [
  { value: "us", label: "United States" },
  { value: "eu", label: "European Union (EEA)" },
  { value: "uk", label: "United Kingdom" },
  { value: "uae", label: "United Arab Emirates" },
  { value: "other", label: "Other" },
];

function jurisdictionToRegion(j: string | null | undefined): "us" | "eu" {
  if (j === "eu" || j === "uk") return "eu";
  return "us";
}

export const ComplianceSection = () => {
  const { currentTeam, userRole, refreshTeam } = useTeam();
  const { toast } = useToast();
  const [subProcessors, setSubProcessors] = useState<SubProcessorRow[]>([]);
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingJurisdiction, setSavingJurisdiction] = useState(false);
  const [jurisdiction, setJurisdiction] = useState<string>(
    (currentTeam as any)?.primary_jurisdiction ?? ""
  );

  const canEdit = userRole === "owner" || userRole === "admin";

  useEffect(() => {
    setJurisdiction((currentTeam as any)?.primary_jurisdiction ?? "");
  }, [currentTeam?.id]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [sp, inv] = await Promise.all([
        supabase
          .from("sub_processors")
          .select("id, name, purpose, region, transfer_mechanism, dpa_url, privacy_policy_url, status")
          .eq("status", "active")
          .order("name"),
        supabase
          .from("data_processing_inventory")
          .select("id, entity, field, category, description, lawful_basis, retention_days, sub_processor_names, never_transfer")
          .order("entity"),
      ]);
      if (cancelled) return;
      setSubProcessors((sp.data ?? []) as SubProcessorRow[]);
      setInventory((inv.data ?? []) as InventoryRow[]);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveJurisdiction = async () => {
    if (!canEdit || !currentTeam?.id || !jurisdiction) return;
    setSavingJurisdiction(true);
    try {
      const { error } = await supabase
        .from("teams")
        .update({
          primary_jurisdiction: jurisdiction,
          data_region: jurisdictionToRegion(jurisdiction),
          ai_data_minimization_level:
            jurisdictionToRegion(jurisdiction) === "eu" ? "strict" : "standard",
        } as any)
        .eq("id", currentTeam.id);
      if (error) throw error;
      toast({ title: "Jurisdiction saved", description: "Compliance posture updated." });
      await refreshTeam?.();
    } catch (e) {
      console.error(e);
      toast({ title: "Could not save jurisdiction", variant: "destructive" });
    } finally {
      setSavingJurisdiction(false);
    }
  };

  const handleExportRopa = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      team_id: currentTeam?.id ?? null,
      team_name: currentTeam?.name ?? null,
      primary_jurisdiction: (currentTeam as any)?.primary_jurisdiction ?? null,
      data_region: (currentTeam as any)?.data_region ?? "us",
      sub_processors: subProcessors,
      data_inventory: inventory,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `exotiq-ropa-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const isEuUk = useMemo(
    () => ["eu", "uk"].includes((currentTeam as any)?.primary_jurisdiction ?? ""),
    [currentTeam]
  );

  return (
    <div className="space-y-8">
      {/* Jurisdiction */}
      <SettingsSection
        title="Operating jurisdiction"
        description="Determines which privacy regime applies to your operation and which agreements we surface for execution."
      >
        <SettingsBlock className="space-y-3 py-4">
          {canEdit ? (
            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
              <Select value={jurisdiction} onValueChange={setJurisdiction}>
                <SelectTrigger className="sm:w-72" aria-label="Primary jurisdiction">
                  <SelectValue placeholder="Select primary jurisdiction" />
                </SelectTrigger>
                <SelectContent>
                  {JURISDICTION_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                onClick={handleSaveJurisdiction}
                disabled={
                  savingJurisdiction ||
                  !jurisdiction ||
                  jurisdiction === ((currentTeam as any)?.primary_jurisdiction ?? "")
                }
              >
                {savingJurisdiction && <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />}
                Save
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Only an owner or admin can change the operating jurisdiction.
            </p>
          )}

          {isEuUk && (
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-text" aria-hidden="true" />
              <span>
                EU/UK posture is active. Personal data sent to AI providers is
                automatically minimized; the Data Processing Agreement must be
                executed by an authorized representative; renter-facing privacy
                notices in this region are pending attorney review.
              </span>
            </p>
          )}
        </SettingsBlock>
      </SettingsSection>

      {/* Sub-processors */}
      <SettingsSection
        title="Sub-processors"
        description="Third parties that may process personal data on our behalf. This list is mirrored into the Data Processing Agreement."
        action={
          <Button variant="outline" size="sm" onClick={handleExportRopa} disabled={loading}>
            <Download className="h-4 w-4 mr-2" aria-hidden="true" />
            Export ROPA
          </Button>
        }
      >
        {loading ? (
          <SettingsBlock className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading…
          </SettingsBlock>
        ) : (
          <ul className="divide-y divide-border">
            {subProcessors.map((sp) => (
              <li key={sp.id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{sp.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{sp.purpose}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {sp.region}
                      {sp.transfer_mechanism ? ` · ${sp.transfer_mechanism}` : ""}
                    </p>
                  </div>
                  {/* Side by side, so the two links' 40 px touch areas do not overlap. */}
                  <div className="flex items-center gap-4 shrink-0">
                    {sp.dpa_url && (
                      <a
                        href={sp.dpa_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="link-hit text-xs underline text-muted-foreground hover:text-foreground"
                      >
                        DPA
                      </a>
                    )}
                    {sp.privacy_policy_url && (
                      <a
                        href={sp.privacy_policy_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="link-hit text-xs underline text-muted-foreground hover:text-foreground"
                      >
                        Privacy
                      </a>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>

      {/* Data inventory */}
      <SettingsSection
        title="Personal-data inventory"
        description="Records of Processing Activity (GDPR Article 30). Use Export ROPA above to download the full machine-readable register."
      >
        {loading ? (
          <SettingsBlock className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading…
          </SettingsBlock>
        ) : (
          <ul className="max-h-96 divide-y divide-border overflow-y-auto">
            {inventory.map((row) => (
              <li key={row.id} className="py-3 text-sm">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-medium break-all">
                    {row.entity}.{row.field}
                  </span>
                  <div className="flex gap-1 shrink-0">
                    <Badge variant="neutral" className="text-xs capitalize">
                      {row.category.replace(/_/g, " ")}
                    </Badge>
                    {row.never_transfer && (
                      <Badge variant="warning" className="text-xs">
                        never transfer
                      </Badge>
                    )}
                  </div>
                </div>
                {row.description && (
                  <p className="text-xs text-muted-foreground">{row.description}</p>
                )}
                <p className="text-xs text-muted-foreground mt-1">
                  Lawful basis: {row.lawful_basis.replace(/_/g, " ")}
                  {row.retention_days
                    ? ` · Retention ${row.retention_days} days`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>

      {/* Owner/admin-only operational compliance panels */}
      {canEdit && (
        <>
          {isEuUk && <EuRepresentativeForm />}
          <RetentionSweepsPanel />
          <DsrRequestsPanel />
          <ErasurePanel />
          <AccessLogPanel />
        </>
      )}
    </div>
  );
};

export default ComplianceSection;
