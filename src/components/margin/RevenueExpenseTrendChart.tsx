import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from "recharts";
import { useMarginData } from "./useMarginData";
import { useMarginFilters } from "./MarginFiltersContext";
import { differenceInDays, format, parseISO, startOfWeek, startOfDay } from "date-fns";
import { localDay } from "@/lib/marginDates";
import { formatCurrency, formatCurrencyCompact } from "@/lib/utils";

export function RevenueExpenseTrendChart() {
  const { bookings, expenses, loading } = useMarginData();
  const { start, end } = useMarginFilters();

  const data = useMemo(() => {
    const days = differenceInDays(end, start);
    const useWeekly = days > 45;
    const bucket = (d: Date) =>
      localDay(useWeekly ? startOfWeek(d, { weekStartsOn: 1 }) : startOfDay(d));

    const map = new Map<string, { period: string; revenue: number; expenses: number }>();
    bookings
      .filter((b) => b.status !== "cancelled")
      .forEach((b) => {
        const key = bucket(new Date(b.start_date));
        const row = map.get(key) || { period: key, revenue: 0, expenses: 0 };
        row.revenue += Number(b.total_value || 0);
        map.set(key, row);
      });
    expenses
      .filter((e) => e.vehicle_id != null)
      .forEach((e) => {
        // A date-only value is that calendar day, not midnight UTC (the day before in the Americas).
        const key = bucket(parseISO(e.expense_date));
        const row = map.get(key) || { period: key, revenue: 0, expenses: 0 };
        row.expenses += Number(e.amount || 0) - Number(e.reimbursed_amount || 0);
        map.set(key, row);
      });
    return Array.from(map.values())
      .sort((a, b) => a.period.localeCompare(b.period))
      .map((r) => ({ ...r, label: format(parseISO(r.period), useWeekly ? "MMM d" : "MMM d") }));
  }, [bookings, expenses, start, end]);

  return (
    <Card variant="flat">
      <CardHeader className="pb-2">
        <CardTitle as="h2" className="text-base">Revenue vs expenses</CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="h-[240px] flex items-center justify-center text-sm text-muted-foreground">Loading…</div>
        ) : data.length === 0 ? (
          <div className="h-[240px] flex items-center justify-center text-sm text-muted-foreground">No activity in range.</div>
        ) : (
          <div className="h-[240px] w-full tabular-nums">
            <ResponsiveContainer>
              <AreaChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} tickFormatter={(v) => formatCurrencyCompact(v)} />
                <Tooltip
                  contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12, fontVariantNumeric: "tabular-nums" }}
                  formatter={(v: number) => formatCurrency(v)}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {/* Chart tokens: revenue is the Gulf Blue series, expenses the neutral grey one. Spending is not an
                    error state, so it is not red. */}
                <Area type="monotone" dataKey="revenue" name="Revenue" stroke="hsl(var(--chart-1))" fill="hsl(var(--chart-1))" fillOpacity={0.12} strokeWidth={2} isAnimationActive={false} />
                <Area type="monotone" dataKey="expenses" name="Expenses" stroke="hsl(var(--chart-3))" fill="hsl(var(--chart-3))" fillOpacity={0.06} strokeWidth={2} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
