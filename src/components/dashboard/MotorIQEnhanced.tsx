import { useMemo, useState } from "react";
import { Brain, BarChart3, Calendar, DollarSign, Layers } from "lucide-react";
import { TabsContent } from "@/components/ui/tabs";
import { ModuleTabs } from "@/components/common/ModuleTabs";
import { useLocationFilteredFleet } from "@/hooks/useLocationFilteredFleet";
import { useMotorIQ } from "@/hooks/useMotorIQ";
import { useUserRole } from "@/hooks/useUserRole";
import { QuickPriceEditorDialog } from "@/components/dialogs/QuickPriceEditorDialog";
import { DemandForecastCard } from "@/components/dashboard/DemandForecastCard";
import { DemandForecastErrorBoundary } from "@/components/dashboard/DemandForecastErrorBoundary";
import { RateTiersMovedCard } from "@/components/motoriq/RateTiersMovedCard";
import { PricingCalendar } from "@/components/dashboard/PricingCalendar";
import { SkeletonAIInsight, SkeletonStatsRow, SkeletonVehicleCard } from "@/components/ui/skeleton-specialized";
import { NoVehiclesState } from "@/components/common/EmptyState";
import { AddVehicleDialog } from "@/components/dialogs/AddVehicleDialog";
import { ApplyRatesDialog } from "@/components/motoriq/ApplyRatesDialog";
import { MotorIQOverview } from "@/components/motoriq/MotorIQOverview";
import { ModuleHeader } from "@/components/dashboard/ModuleHeader";
import { PricingEngineCard } from "@/components/motoriq/PricingEngineCard";

type TabId = "overview" | "calendar" | "pricing" | "forecast" | "rate-tiers";

export const MotorIQEnhanced = () => {
  const { vehicles, bookings, applyPriceOptimization, loading, createVehicle } = useLocationFilteredFleet();
  const motoriq = useMotorIQ();
  const { hasRoleOrHigher } = useUserRole();
  const canApply = hasRoleOrHigher("manager");

  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [applyIds, setApplyIds] = useState<string[] | null>(null); // null = closed; [] = all changes
  const [editVehicleId, setEditVehicleId] = useState<string | null>(null);

  const recommendations = motoriq.snapshot?.recommendations ?? [];
  const editVehicle = useMemo(() => (editVehicleId ? (vehicles.find((v) => v.id === editVehicleId) ?? null) : null), [editVehicleId, vehicles]);
  const editRecommendation = useMemo(() => recommendations.find((r) => r.vehicleId === editVehicleId) ?? null, [recommendations, editVehicleId]);

  const dialogRecs = useMemo(() => {
    if (applyIds === null) return [];
    const changes = recommendations.filter((r) => r.action !== "hold");
    return applyIds.length ? changes.filter((r) => applyIds.includes(r.vehicleId)) : changes;
  }, [applyIds, recommendations]);

  if (!loading && vehicles.length === 0) {
    return (
      <div className="space-y-6">
        <ModuleHeader title="MotorIQ" />
        <NoVehiclesState onAddVehicle={() => setShowAddVehicle(true)} />
        <AddVehicleDialog open={showAddVehicle} onOpenChange={setShowAddVehicle} onSubmit={createVehicle} />
      </div>
    );
  }

  if (loading || !motoriq.snapshot) {
    return (
      <div className="space-y-6" aria-busy="true">
        <ModuleHeader title="MotorIQ" />
        <SkeletonAIInsight />
        <SkeletonStatsRow count={4} />
        <SkeletonVehicleCard />
        <SkeletonVehicleCard />
      </div>
    );
  }

  const openTab = (tab: "pricing" | "forecast" | "calendar") => setActiveTab(tab);

  return (
    <>
      <ApplyRatesDialog
        open={applyIds !== null}
        onOpenChange={(o) => { if (!o) setApplyIds(null); }}
        recommendations={dialogRecs}
        onApply={(vehicleId, rate) => applyPriceOptimization(vehicleId, rate)}
      />
      <QuickPriceEditorDialog
        open={editVehicleId !== null}
        onOpenChange={(o) => { if (!o) setEditVehicleId(null); }}
        vehicle={editVehicle as any}
        onApplyRate={async (vehicleId, rate) => { await applyPriceOptimization(vehicleId, rate); }}
        recommendation={editRecommendation}
      />

      {/* No overflow-x-hidden here: it clipped the tab bar's edge-to-edge rule, so MotorIQ's hairline stopped
          at the content edge while every other module's ran to the screen edge. */}
      <div className="w-full space-y-4">
        {/* One visible page title, the same in every module. */}
        <ModuleHeader title="MotorIQ" />
        <ModuleTabs
          tabs={[
            // Phone labels are the desktop names, shortened but never renamed ("Home" and "Trends" were
            // different words, and "Home" also clashed with the bottom navigation).
            { id: "overview", label: "Overview", shortLabel: "Overview", icon: Brain },
            { id: "calendar", label: "Calendar", shortLabel: "Calendar", icon: Calendar },
            { id: "pricing", label: "Dynamic Pricing", shortLabel: "Pricing", icon: DollarSign },
            { id: "forecast", label: "Demand Forecast", shortLabel: "Forecast", icon: BarChart3 },
            { id: "rate-tiers", label: "Rate Tiers", shortLabel: "Rate Tiers", icon: Layers },
          ]}
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as TabId)}
        >
          <TabsContent value="overview" className="space-y-6">
            <MotorIQOverview
              state={motoriq}
              canApply={canApply}
              onApplyRates={(ids) => setApplyIds(ids ?? [])}
              onOpenVehicle={setEditVehicleId}
              onOpenTab={openTab}
            />
          </TabsContent>

          <TabsContent value="calendar" className="space-y-6">
            <PricingCalendar />
          </TabsContent>

          <TabsContent value="pricing" className="space-y-6">
            <PricingEngineCard
              state={motoriq}
              canApply={canApply}
              onApplyRates={(ids) => setApplyIds(ids ?? [])}
              onEditRate={setEditVehicleId}
            />
          </TabsContent>

          <TabsContent value="forecast" className="space-y-6">
            <DemandForecastErrorBoundary>
              <DemandForecastCard bookings={bookings} vehicles={vehicles} />
            </DemandForecastErrorBoundary>
          </TabsContent>

          <TabsContent value="rate-tiers" className="space-y-6">
            <RateTiersMovedCard />
          </TabsContent>
        </ModuleTabs>
      </div>
    </>
  );
};

export default MotorIQEnhanced;
