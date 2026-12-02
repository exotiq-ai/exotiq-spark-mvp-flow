import { useEffect, useRef, useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useUserRole } from "@/hooks/useUserRole";
import { Card, CardContent } from "@/components/ui/card";
import { Lock } from "lucide-react";
import { MarginFiltersProvider } from "@/components/margin/MarginFiltersContext";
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
import { useSearchParams } from "react-router-dom";

type MarginTab = "vehicles" | "expenses" | "review" | "partners" | "payouts" | "deposits";
const MARGIN_TABS: readonly MarginTab[] = ["vehicles", "expenses", "review", "partners", "payouts", "deposits"];

export default function MarginEnhanced() {
  const { isManagerOrHigher, loading } = useUserRole();
  const isMobile = useIsMobile();
  // A link such as /dashboard/margin?tab=expenses (the "View" action after approving an expense) opens that tab.
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<MarginTab>(() => {
    const wanted = searchParams.get("tab") as MarginTab | null;
    return wanted && MARGIN_TABS.includes(wanted) ? wanted : "vehicles";
  });
  const tabScrollerRef = useRef<HTMLDivElement>(null);

  // Keep the active tab visible inside the tab strip (for example after "Needs your attention" jumps to
  // Payouts on a phone). Only the strip scrolls; the page never moves sideways.
  useEffect(() => {
    const scroller = tabScrollerRef.current;
    const active = scroller?.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
    if (!scroller || !active || typeof scroller.scrollTo !== "function") return;
    const offset = active.getBoundingClientRect().left - scroller.getBoundingClientRect().left + scroller.scrollLeft;
    scroller.scrollTo({ left: Math.max(0, offset - (scroller.clientWidth - active.offsetWidth) / 2), behavior: "smooth" });
  }, [tab]);

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <ModuleHeader title="Margin" />
        <p className="text-sm text-muted-foreground">Loading Margin…</p>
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

  const tabs: { value: MarginTab; label: string }[] = [
    { value: "vehicles", label: "Per-Vehicle P&L" },
    { value: "expenses", label: "Expenses" },
    { value: "review", label: "Review" },
    { value: "partners", label: "Partners" },
    { value: "payouts", label: "Payouts" },
    { value: "deposits", label: "Deposits" },
  ];

  return (
    <MarginFiltersProvider>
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

        <MarginActionStrip onNavigate={goToTab} />

        <MarginPeriodSummary />

        <Tabs id="margin-tabs" value={tab} onValueChange={(v) => setTab(v as MarginTab)} className="w-full">
          {/* The wrapper scrolls, not the list: a w-max list never overflows itself, so on a phone the
              last tabs sat off-screen and focusing one shifted the whole page sideways. One content-width
              row at every width also stops "Per-Vehicle P&L" spilling out of a sixth-width cell on tablet. */}
          <div
            ref={tabScrollerRef}
            data-testid="margin-tabs-scroller"
            className="max-w-full overflow-x-auto overscroll-x-contain border-b border-border [scrollbar-width:thin]"
          >
            {/* Underline tabs, like the tab bar of every other module: the active one carries the orange line. */}
            <TabsList className="inline-flex h-auto w-max gap-0 rounded-none bg-transparent p-0">
              {tabs.map((t) => (
                <TabsTrigger
                  key={t.value}
                  value={t.value}
                  className="shrink-0 min-h-11 rounded-none border-b-2 border-transparent px-3 text-muted-foreground hover:text-foreground data-[state=active]:border-accent data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none"
                >
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <TabsContent value="vehicles" className="mt-4 space-y-4">
            <VehiclePnLTable />
            <MarginCharts />
          </TabsContent>
          <TabsContent value="expenses" className="mt-4">
            <ExpensesTab />
          </TabsContent>
          <TabsContent value="review" className="mt-4">
            <ReviewTab />
          </TabsContent>
          <TabsContent value="partners" className="mt-4">
            <PartnersTab />
          </TabsContent>
          <TabsContent value="payouts" className="mt-4">
            <PartnerPayoutsTab />
          </TabsContent>
          <TabsContent value="deposits" className="mt-4">
            <DepositLedgerTab />
          </TabsContent>
        </Tabs>
      </div>
    </MarginFiltersProvider>
  );
}
