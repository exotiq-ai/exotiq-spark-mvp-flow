import { useState } from "react";
import { KpiMoney, KpiRail } from "@/components/common/KpiRail";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { useRealtimeTable } from "@/hooks/useRealtimeTable";
import { useFleet } from "@/contexts/FleetContext";
import { useTeam } from "@/contexts/TeamContext";
import { DamageReportDialog } from "@/components/dialogs/DamageReportDialog";
import { VehicleDetailsDialog } from "@/components/dialogs/VehicleDetailsDialog";
import { VehicleThumbnail } from "@/components/common/VehicleThumbnail";
import {
  AlertTriangle,
  Plus,
  Search,
  FileText,
  CheckCircle2,
  Clock,
  XCircle,
  MessageSquare,
  ChevronDown,
} from "lucide-react";
import { useMoney } from "@/hooks/useMoney";
import { EntityCommentThread } from "@/components/comments/EntityCommentThread";
import { claimSeverityBadge, claimStatusBadge, formatDay, sentenceCase } from "@/lib/statusLabels";
import { cn } from "@/lib/utils";
import {
  SECTION_CARD,
  SECTION_CARD_EMPTY,
  SECTION_CARD_HEADER,
  SECTION_CARD_INSET,
  SECTION_CARD_LIST,
} from "@/lib/homeSurface";

export const DamageClaimsSection = () => {
  const { damageClaims, vehicles, maintenance } = useLocationFilteredFleet();
  const { money } = useMoney();
  const { refreshDamageClaims } = useFleet();
  const { currentTeam } = useTeam();

  // Page-level realtime subscription for damage_claims table
  useRealtimeTable('damage_claims', {
    teamId: currentTeam?.id,
    onUpdate: refreshDamageClaims,
  });

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [showReportDialog, setShowReportDialog] = useState(false);
  const [showVehicleDetails, setShowVehicleDetails] = useState(false);
  const [expandedThreads, setExpandedThreads] = useState<Set<string>>(new Set());
  const [selectedVehicle, setSelectedVehicle] = useState<{
    id: string;
    name: string;
    make: string;
    model: string;
    year: number;
    status: string;
    dailyRate: number;
  } | null>(null);
  const [selectedVehicleClaims, setSelectedVehicleClaims] = useState<typeof damageClaims>([]);
  const [selectedVehicleMaintenance, setSelectedVehicleMaintenance] = useState<typeof maintenance>([]);

  const handleVehicleClick = (vehicleId: string) => {
    const vehicle = vehicles.find(v => v.id === vehicleId);
    if (vehicle) {
      // Get all claims for this vehicle
      const vehicleClaims = damageClaims.filter(c => c.vehicle_id === vehicleId);
      // Get all maintenance for this vehicle
      const vehicleMaintenance = maintenance.filter(m => m.vehicle_id === vehicleId);
      
      setSelectedVehicle({
        id: vehicle.id,
        name: vehicle.name,
        make: vehicle.make,
        model: vehicle.model,
        year: vehicle.year,
        status: vehicle.status,
        dailyRate: Number(vehicle.current_rate),
      });
      setSelectedVehicleClaims(vehicleClaims);
      setSelectedVehicleMaintenance(vehicleMaintenance);
      setShowVehicleDetails(true);
    }
  };

  const filteredClaims = damageClaims.filter(claim => {
    const vehicle = vehicles.find(v => v.id === claim.vehicle_id);
    const vehicleName = vehicle?.name?.toLowerCase() || '';
    const description = claim.description?.toLowerCase() || '';
    const searchLower = searchTerm.toLowerCase().trim();
    
    const matchesSearch = vehicleName.includes(searchLower) || description.includes(searchLower);
    const matchesStatus = statusFilter === "all" || claim.claim_status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const claimStats = {
    total: damageClaims.length,
    open: damageClaims.filter(c => c.claim_status === 'open').length,
    pending: damageClaims.filter(c => c.claim_status === 'pending_review').length,
    resolved: damageClaims.filter(c => c.claim_status === 'resolved').length,
    totalCost: damageClaims.reduce((sum, c) => sum + (Number(c.actual_cost) || Number(c.estimated_cost) || 0), 0)
  };

  // A rail cell that filters the list below (pressed when it is the filter that is on).
  const filterCell = (status: string, what: string) => ({
    pressed: statusFilter === status,
    onClick: () => setStatusFilter(status),
    actionLabel: `Show ${what}`,
  });

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'open': return <Clock className="h-4 w-4" aria-hidden="true" />;
      case 'pending_review': return <AlertTriangle className="h-4 w-4" aria-hidden="true" />;
      case 'resolved': return <CheckCircle2 className="h-4 w-4" aria-hidden="true" />;
      case 'rejected': return <XCircle className="h-4 w-4" aria-hidden="true" />;
      default: return <FileText className="h-4 w-4" aria-hidden="true" />;
    }
  };

  return (
    <>
      <DamageReportDialog
        open={showReportDialog}
        onOpenChange={setShowReportDialog}
        vehicles={vehicles}
      />

      {selectedVehicle && (
        <VehicleDetailsDialog
          open={showVehicleDetails}
          onOpenChange={setShowVehicleDetails}
          vehicleName={selectedVehicle.name}
          vehicleDetails={selectedVehicle}
          damageClaims={selectedVehicleClaims}
          maintenanceSchedules={selectedVehicleMaintenance}
        />
      )}

      <div className="space-y-6">
        {/* Summary: one rail, and it is also the filter (the pressed cells). A second row of status chips
            under it showed the same four states twice (round 5, opus-B R5-3). Open is coloured only when there
            is something to do. */}
        <div className="border-b border-border pb-4">
          <KpiRail
            label="Claim totals"
            items={[
              { key: "open", label: "Open", value: claimStats.open, tone: claimStats.open > 0 ? "warning" : "default", ...filterCell("open", "open claims") },
              { key: "pending", label: "Pending review", value: claimStats.pending, ...filterCell("pending_review", "claims pending review") },
              { key: "resolved", label: "Resolved", value: claimStats.resolved, ...filterCell("resolved", "resolved claims") },
              { key: "total", label: "All claims", value: claimStats.total, ...filterCell("all", "every claim") },
              { key: "cost", label: "Total cost", value: <KpiMoney amount={claimStats.totalCost} format={money} />, hint: "Actual, or estimated where not final" },
            ]}
          />
        </div>

        {/* Claims: one card (round 16). New claim and the search in its header, one hairline row per claim on the
            card's inset. */}
        <section aria-label="Damage claims" className={SECTION_CARD}>
          <div className={cn(SECTION_CARD_HEADER, "items-center justify-between gap-3")}>
            <h2 className="text-lg font-semibold">Damage claims</h2>
            <Button onClick={() => setShowReportDialog(true)} className="min-h-10 w-full sm:w-auto">
              <Plus className="h-4 w-4 mr-2" aria-hidden="true" />
              New claim
            </Button>
            {/* Search: the header's last line, the full width of the card. */}
            <div className="relative basis-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <Input
                aria-label="Search claims"
                placeholder="Search claims"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>

          {/* Claims List */}
          {filteredClaims.length === 0 ? (
            // An empty card keeps its header, with one muted line.
            <p className={SECTION_CARD_EMPTY}>
              {damageClaims.length === 0
                ? "No damage claims. A claim you report appears here with its costs and status."
                : "No claims match. Choose \"All claims\" or clear the search."}
            </p>
          ) : (
            <ul className={SECTION_CARD_LIST}>
              {filteredClaims.map((claim) => {
                const vehicle = vehicles.find(v => v.id === claim.vehicle_id);
                return (
                  <li
                    key={claim.id}
                    className={cn("py-4", SECTION_CARD_INSET)}
                  >
                    {/* The thumbnail sits beside the name at every width (on a phone it took a row of its own). */}
                    <div className="mb-3 flex items-start gap-3">
                      <VehicleThumbnail 
                        vehicleName={vehicle?.name || ''} 
                        imageUrl={vehicle?.image_url}
                        size="avatar"
                        onClick={() => handleVehicleClick(claim.vehicle_id)}
                        className="flex-shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        {/* A row title, not a heading (one face for row titles across Vault). The name wraps
                            rather than being cut beside the status. */}
                        <p className="row-title text-sm">
                          {/* A stand-alone text link that is an action: 40 px tall on touch widths. */}
                          <button
                            type="button"
                            className="inline-flex min-h-10 max-w-full items-center text-left [overflow-wrap:anywhere] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm lg:min-h-0"
                            onClick={() => handleVehicleClick(claim.vehicle_id)}
                          >
                            {vehicle?.name || 'Unknown vehicle'}
                          </button>
                        </p>
                        {/* Below sm the status joins the severity line, so the name and description get the width. */}
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <Badge variant={claimSeverityBadge(claim.severity).variant}>
                            {claimSeverityBadge(claim.severity).label}
                          </Badge>
                          <Badge variant={claimStatusBadge(claim.claim_status).variant} className="whitespace-nowrap sm:hidden">
                            <span className="flex items-center gap-1">
                              {getStatusIcon(claim.claim_status || 'open')}
                              {claimStatusBadge(claim.claim_status).label}
                            </span>
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">{claim.description}</p>
                      </div>
                      <Badge variant={claimStatusBadge(claim.claim_status).variant} className="hidden flex-shrink-0 self-start whitespace-nowrap sm:inline-flex">
                        <span className="flex items-center gap-1">
                          {getStatusIcon(claim.claim_status || 'open')}
                          {claimStatusBadge(claim.claim_status).label}
                        </span>
                      </Badge>
                    </div>

                    {/* Four facts, always four cells in the same order (an empty actual cost said nothing and let
                        "Reported" slide into its column): two by two on a phone, one row from lg. */}
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm lg:grid-cols-4">
                      <div className="min-w-0">
                        <dt className="text-xs text-muted-foreground">Type</dt>
                        <dd className="font-medium">{sentenceCase(claim.claim_type) || "Not set"}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-xs text-muted-foreground">Estimated</dt>
                        <dd className="font-medium tabular-nums">{money(claim.estimated_cost || 0)}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-xs text-muted-foreground">Actual</dt>
                        <dd className={claim.actual_cost ? "font-medium tabular-nums" : "text-muted-foreground"}>
                          {claim.actual_cost ? money(claim.actual_cost) : "Not final"}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-xs text-muted-foreground">Reported</dt>
                        <dd className="font-medium tabular-nums">{formatDay(claim.reported_date, "No date")}</dd>
                      </div>
                      {claim.insurance_claim_number && (
                        <div className="col-span-2 min-w-0">
                          <dt className="text-xs text-muted-foreground">Insurance claim number</dt>
                          <dd className="font-medium [overflow-wrap:anywhere]">{claim.insurance_claim_number}</dd>
                        </div>
                      )}
                    </dl>

                    {/* Activity (mentions) — audit-log style */}
                    {claim.team_id && (
                      <div className="mt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedThreads((prev) => {
                              const next = new Set(prev);
                              if (next.has(claim.id)) next.delete(claim.id);
                              else next.add(claim.id);
                              return next;
                            });
                          }}
                          aria-expanded={expandedThreads.has(claim.id)}
                          className="flex min-h-10 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm lg:min-h-8"
                        >
                          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                          {expandedThreads.has(claim.id) ? "Hide discussion" : "Discuss"}
                          <ChevronDown
                            aria-hidden="true"
                            className={`h-3 w-3 transition-transform ${expandedThreads.has(claim.id) ? "rotate-180" : ""}`}
                          />
                        </button>
                        {expandedThreads.has(claim.id) && (
                          <div className="mt-2">
                            <EntityCommentThread
                              entityType="damage_claim"
                              entityId={claim.id}
                              teamId={claim.team_id}
                              recordLabel={`claim on ${vehicle?.name || "vehicle"}`}
                              density="compact"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
};
