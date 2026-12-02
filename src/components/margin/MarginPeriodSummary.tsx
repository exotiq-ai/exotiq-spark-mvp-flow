import { Card, CardContent } from "@/components/ui/card";
import { marginNothingToChart, marginSummary } from "@/lib/marginSummary";
import { useMarginData } from "./useMarginData";
import { MarginOverview } from "./MarginOverview";
import { RevenueBySourceCard } from "./RevenueBySourceCard";
import { RevenueExpenseTrendChart } from "./RevenueExpenseTrendChart";
import { ExpenseBreakdownChart } from "./ExpenseBreakdownChart";
import { TopBottomMarginVehicles } from "./TopBottomMarginVehicles";
import { TenantOverheadCard } from "./TenantOverheadCard";

/**
 * The period summary of Margin: Operator net and the shared rails (one calculation and one layout for phone
 * and desktop).
 * It sits directly above the working tabs; the charts live inside the Per-Vehicle P&L tab (MarginCharts),
 * so Expenses, Review, Partners, Payouts and Deposits are never two screens below the fold.
 */
export function MarginPeriodSummary() {
  const { loading, bookings, payments, expenses, payouts, pendingPayouts } = useMarginData();
  const summary = marginSummary({ bookings, payments, expenses, payouts, pendingPayouts });

  return <MarginOverview loading={loading} summary={summary} />;
}

/**
 * The period's charts. With nothing to draw the five chart cards would each show their own empty state,
 * so they collapse to one compact note. "Nothing to draw" is read from the summary's own counts
 * (`marginNothingToChart`): a period holding only cancelled bookings or quotes is as empty as one with
 * no rows at all, and the summary above already says "0 bookings".
 */
export function MarginCharts() {
  const { loading, bookings, payments, expenses, payouts, pendingPayouts } = useMarginData();
  const summary = marginSummary({ bookings, payments, expenses, payouts, pendingPayouts });
  const nothingToChart = !loading && marginNothingToChart(summary, expenses.length);

  if (nothingToChart) {
    return (
      <Card variant="flat" className="border-dashed">
        <CardContent className="p-4 text-center text-sm text-muted-foreground">
          No revenue or expenses in this period, so there is nothing to chart. Change the period or the
          filters, or record activity, to see revenue, expenses and vehicle rankings here.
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
