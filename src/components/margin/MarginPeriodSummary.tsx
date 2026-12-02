import { Card, CardContent } from "@/components/ui/card";
import { marginSummary } from "@/lib/marginSummary";
import { useMarginData } from "./useMarginData";
import { MarginOverview } from "./MarginOverview";
import { MarginHeroOverview } from "./MarginHeroOverview";
import { RevenueBySourceCard } from "./RevenueBySourceCard";
import { RevenueExpenseTrendChart } from "./RevenueExpenseTrendChart";
import { ExpenseBreakdownChart } from "./ExpenseBreakdownChart";
import { TopBottomMarginVehicles } from "./TopBottomMarginVehicles";
import { TenantOverheadCard } from "./TenantOverheadCard";

/**
 * The period summary of Margin: the KPI tiles (one calculation for phone and desktop) and the charts.
 * When the period has no bookings and no expenses the five chart cards would each show their own empty
 * state (about two screens of nothing above the working tabs), so they collapse to one compact note.
 */
export function MarginPeriodSummary({ isMobile }: { isMobile: boolean }) {
  const { loading, bookings, payments, expenses, payouts, pendingPayouts } = useMarginData();
  const summary = marginSummary({ bookings, payments, expenses, payouts, pendingPayouts });
  const nothingToChart = !loading && bookings.length === 0 && expenses.length === 0;

  return (
    <>
      {isMobile ? (
        <MarginHeroOverview loading={loading} summary={summary} />
      ) : (
        <MarginOverview loading={loading} summary={summary} />
      )}

      {nothingToChart ? (
        <Card className="border-dashed">
          <CardContent className="p-4 text-center text-sm text-muted-foreground">
            No bookings or expenses in this period, so there is nothing to chart. Adjust the filters or record
            activity to see revenue, expenses and vehicle rankings here.
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2">
              <RevenueExpenseTrendChart />
            </div>
            <ExpenseBreakdownChart />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <RevenueBySourceCard />
            <div className="lg:col-span-2">
              <TopBottomMarginVehicles />
            </div>
          </div>

          <TenantOverheadCard />
        </>
      )}
    </>
  );
}
