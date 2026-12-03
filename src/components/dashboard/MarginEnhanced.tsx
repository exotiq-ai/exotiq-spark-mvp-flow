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
import { useMarginFiltersFitInline } from "@/components/margin/marginFilterFit";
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
  // The inline filter bar only where its widest state fits the controls row; anywhere narrower (phones,
  // tablets, a laptop with the sidebar open) the row holds the "Filters" button and sheet (fable-B R8-1).
  const [controlsRow, setControlsRow] = useState<HTMLDivElement | null>(null);
  const filtersFitInline = useMarginFiltersFitInline(controlsRow);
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

  // Partners and Payouts are all-time ledgers: the period, location, vehicle and source filters change
  // nothing there, so the filter controls give way to one line that says so (round 6, fable-B R6-5).
  const periodFiltered = showsPeriodSummary(tab);
  const allPeriodsNote = (
    <p className="truncate text-sm text-muted-foreground" data-testid="margin-all-periods">
      Partners and payouts cover all periods.
    </p>
  );
  const controls = periodFiltered
    ? (filtersFitInline ? <MarginFilterBar /> : <MarginMobileFilterSheet />)
    : allPeriodsNote;

  // The period's figures sit at the top of the tabs they describe (P&L, Expenses, Review, Deposits), under
  // the tab bar. Above the bar, with the attention strip, they made it jump between three heights as tabs
  // changed (round 6, fable-B R6-3, opus-B R6-2); now the bar comes straight after the header on every tab.
  const periodLead = <MarginPeriodSummary />;

  return (
    <MarginFiltersProvider>
      {/* One read of the period's figures for the whole page, whichever components show them. */}
      <MarginDataProvider>
      {/* No padding, width cap or centring of its own: the dashboard shell insets every module the same way, so
          the title starts at the same place here as in Pulse, MotorIQ, FleetCopilot and Vault. */}
      <div className="space-y-4 md:space-y-6">
        {/* The same header as every module. Its controls take one reserved row under the title on every tab
            and at every width: the filters on the period tabs, the "all periods" line on Partners and Payouts.
            The row has one fixed height and never wraps, so the tab bar below sits at the same height whichever
            tab is open (round 7, fable-B R7-1); the inline bar is used only where its widest state fits the row,
            the "Filters" button everywhere else, so no control is ever past the edge (round 8, fable-B R8-1). The description
            is true on every tab (fable-B R7-2, sonnet-B R7-1). */}
        <ModuleHeader title="Margin" description="Where the money went." controlsBelow>
          <div
            ref={setControlsRow}
            className="flex h-10 min-w-0 items-center md:h-11 [&>*]:min-w-0 [&>*]:flex-1"
            data-testid="margin-controls-row"
          >
            {controls}
          </div>
        </ModuleHeader>

        {/* The tab bar comes straight after the header and filters on every tab. */}
        <ModuleTabs
          id="margin-tabs"
          tabs={MARGIN_TABS}
          variant="scroll"
          value={tab}
          onValueChange={(v) => setTab(v as MarginTab)}
        >
          {/* Mounted once for every tab (its counts are read on mount), under the bar so it never moves it. */}
          <div className="mb-4 empty:hidden" data-testid="margin-attention">
            <MarginActionStrip onNavigate={goToTab} activeTab={tab} />
          </div>
          <TabsContent value="vehicles" className="mt-0 space-y-4">
            {periodLead}
            <VehiclePnLTable />
            <MarginCharts />
          </TabsContent>
          <TabsContent value="expenses" className="mt-0">
            <div className="mb-4">{periodLead}</div>
            <ExpensesTab />
          </TabsContent>
          <TabsContent value="review" className="mt-0">
            <div className="mb-4">{periodLead}</div>
            <ReviewTab />
          </TabsContent>
          <TabsContent value="partners" className="mt-0">
            <PartnersTab />
          </TabsContent>
          <TabsContent value="payouts" className="mt-0">
            <PartnerPayoutsTab />
          </TabsContent>
          <TabsContent value="deposits" className="mt-0">
            <div className="mb-4">{periodLead}</div>
            <DepositLedgerTab />
          </TabsContent>
        </ModuleTabs>
      </div>
      </MarginDataProvider>
    </MarginFiltersProvider>
  );
}
