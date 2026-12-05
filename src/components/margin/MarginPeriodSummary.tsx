import { MarginLoadError } from "./MarginLoadError";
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
  const { loading, error, reload, bookings, payments, expenses, payouts, pendingPayouts } = useMarginData();
  const summary = marginSummary({ bookings, payments, expenses, payouts, pendingPayouts });

  // A failed read is an error with Retry, never "$0.00 · No activity".
  if (error) return <MarginLoadError message={error} onRetry={reload} />;
  return <MarginOverview loading={loading} summary={summary} empty={marginNothingToChart(summary, expenses.length)} />;
}

/**
 * The period's charts. With nothing to draw, nothing is drawn: the table above already says the period is
 * empty (round 3: a second dashed note under it said the same thing again). "Nothing to draw" is read from the summary's own counts
 * (`marginNothingToChart`): a period holding only cancelled bookings or quotes is as empty as one with
 * no rows at all, and the summary above already says "0 bookings".
 */
export function MarginCharts() {
  const { loading, error, bookings, payments, expenses, payouts, pendingPayouts } = useMarginData();
  const summary = marginSummary({ bookings, payments, expenses, payouts, pendingPayouts });
  const nothingToChart = !loading && marginNothingToChart(summary, expenses.length);

  if (error || nothingToChart) return null;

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
