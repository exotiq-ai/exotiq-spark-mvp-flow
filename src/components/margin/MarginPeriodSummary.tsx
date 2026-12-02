import { Card, CardContent } from "@/components/ui/card";
import { marginSummary } from "@/lib/marginSummary";
import { useMarginData } from "./useMarginData";
import { MarginOverview } from "./MarginOverview";
import { RevenueBySourceCard } from "./RevenueBySourceCard";
import { RevenueExpenseTrendChart } from "./RevenueExpenseTrendChart";
import { ExpenseBreakdownChart } from "./ExpenseBreakdownChart";
import { TopBottomMarginVehicles } from "./TopBottomMarginVehicles";
import { TenantOverheadCard } from "./TenantOverheadCard";

/**
 * The period summary of Margin: the KPI tiles (one calculation and one layout for phone and desktop).
 * It sits directly above the working tabs; the charts live inside the Per-Vehicle P&L tab (MarginCharts),
 * so Expenses, Review, Partners, Payouts and Deposits are never two screens below the fold.
 */
export function MarginPeriodSummary() {
  const { loading, bookings, payments, expenses, payouts, pendingPayouts } = useMarginData();
  const summary = marginSummary({ bookings, payments, expenses, payouts, pendingPayouts });

  return <MarginOverview loading={loading} summary={summary} />;
}

/**
 * The period's charts. With no bookings and no expenses the five chart cards would each show their own
 * empty state, so they collapse to one compact note.
 */
export function MarginCharts() {
  const { loading, bookings, expenses } = useMarginData();
  const nothingToChart = !loading && bookings.length === 0 && expenses.length === 0;

  if (nothingToChart) {
    return (
      <Card variant="flat" className="border-dashed">
        <CardContent className="p-4 text-center text-sm text-muted-foreground">
          No bookings or expenses in this period, so there is nothing to chart. Adjust the filters or record
          activity to see revenue, expenses and vehicle rankings here.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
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
    </div>
  );
}
