import { useState } from "react";
import { ModuleTabs, TabsContent, type ModuleTab } from "@/components/common/ModuleTabs";
import { useUserRole } from "@/hooks/useUserRole";
import { Card, CardContent } from "@/components/ui/card";
import { Banknote, Car, ClipboardCheck, Handshake, Lock, Receipt, ShieldCheck } from "lucide-react";
import { MarginFiltersProvider } from "@/components/margin/MarginFiltersContext";
import { MarginDataProvider } from "@/components/margin/useMarginData";
import { MarginFilterBar } from "@/components/margin/MarginFilterBar";
import { MarginMobileFilterSheet } from "@/components/margin/MarginMobileFilterSheet";
import { MarginCharts, MarginPeriodSummary } from "@/components/margin/MarginPeriodSummary";
import { MarginActionStrip } from "@/components/margin/MarginActionStrip";
import { VehiclePnLTable } from "@/components/margin/VehiclePnLTable";
import { ExpensesTab } from "@/components/margin/ExpensesTab";
import { PartnerPayoutsTab } from "@/components/margin/PartnerPayoutsTab";
import { PartnersTab } from "@/components/margin/PartnersTab";
import { DepositLedgerTab } from "@/components/margin/DepositLedgerTab";
import { ReviewTab } from "@/components/margin/ReviewTab";
import { useIsMobile } from "@/hooks/use-mobile";
import { ModuleHeader } from "@/components/dashboard/ModuleHeader";
import { SkeletonModuleBody } from "@/components/ui/skeleton-specialized";
import { showsPeriodSummary } from "@/lib/marginSummary";

type MarginTab = "vehicles" | "expenses" | "review" | "partners" | "payouts" | "deposits";

// The same tab bar as every other module (it was a hand-built strip with its own look). Six tabs do not
// fit a phone as equal columns, so below lg the row scrolls sideways.
const MARGIN_TABS: (ModuleTab & { id: MarginTab })[] = [
  { id: "vehicles", label: "Per-vehicle P&L", icon: Car },
  { id: "expenses", label: "Expenses", icon: Receipt },
  { id: "review", label: "Review", icon: ClipboardCheck },
  { id: "partners", label: "Partners", icon: Handshake },
  { id: "payouts", label: "Payouts", icon: Banknote },
  { id: "deposits", label: "Deposits", icon: ShieldCheck },
];

export default function MarginEnhanced() {
  const { isManagerOrHigher, loading } = useUserRole();
  const isMobile = useIsMobile();
  // Which tab is open is kept in the address by the tab bar: /dashboard/margin?tab=expenses (the "View"
  // action after approving an expense) opens that tab, and a refresh or a shared link stays on it.
  // "vehicles" is only the starting point when the address names none.
  const [tab, setTab] = useState<MarginTab>("vehicles");

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <ModuleHeader title="Margin" />
        <SkeletonModuleBody figures={3} rows={5} />
      </div>
    );
  }

  if (!isManagerOrHigher) {
    return (
      <div className="space-y-4">
        <ModuleHeader title="Margin" />
        <Card variant="flat">
          <CardContent className="py-12 text-center space-y-3">
            <Lock className="h-8 w-8 mx-auto text-muted-foreground" aria-hidden="true" />
            <h2 className="text-lg font-semibold">Manager access required</h2>
            <p className="text-sm text-muted-foreground">
              Margin contains financial data and is restricted to Owners, Admins, and Managers.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const goToTab = (t: MarginTab) => {
    setTab(t);
    // Scroll the tab section into view so the click has a visible result
    requestAnimationFrame(() => {
      document.getElementById("margin-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  return (
    <MarginFiltersProvider>
      {/* One read of the period's figures for the whole page, whichever components show them. */}
      <MarginDataProvider>
      {/* No padding, width cap or centring of its own: the dashboard shell insets every module the same way, so
          the title starts at the same place here as in Pulse, MotorIQ, FleetCopilot and Vault. */}
      <div className="space-y-4 md:space-y-6">
        {/* The same header as every module; the period filter sits beside the title where there is room. */}
        <ModuleHeader
          title="Margin"
          description="Where the money went this period. Filter by date, location, vehicle or source."
        >
          {!isMobile && <MarginFilterBar />}
        </ModuleHeader>

        {isMobile && <MarginMobileFilterSheet />}

        <MarginActionStrip onNavigate={goToTab} activeTab={tab} />

        {/* The period's figures sit over the tabs they describe. Partners and Payouts are all-time ledgers with
            their own summary, so the period headline is not drawn over them (round 5, sonnet-B R5-3). */}
        {showsPeriodSummary(tab) && <MarginPeriodSummary />}

        <ModuleTabs
          id="margin-tabs"
          tabs={MARGIN_TABS}
          variant="scroll"
          value={tab}
          onValueChange={(v) => setTab(v as MarginTab)}
        >
          <TabsContent value="vehicles" className="mt-0 space-y-4">
            <VehiclePnLTable />
            <MarginCharts />
          </TabsContent>
          <TabsContent value="expenses" className="mt-0">
            <ExpensesTab />
          </TabsContent>
          <TabsContent value="review" className="mt-0">
            <ReviewTab />
          </TabsContent>
          <TabsContent value="partners" className="mt-0">
            <PartnersTab />
          </TabsContent>
          <TabsContent value="payouts" className="mt-0">
            <PartnerPayoutsTab />
          </TabsContent>
          <TabsContent value="deposits" className="mt-0">
            <DepositLedgerTab />
          </TabsContent>
        </ModuleTabs>
      </div>
      </MarginDataProvider>
    </MarginFiltersProvider>
  );
}
