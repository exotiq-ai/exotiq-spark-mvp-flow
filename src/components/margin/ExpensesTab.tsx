import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { AddExpenseDialog } from "@/components/margin/AddExpenseDialog";
import { RecurringTemplatesTab } from "@/components/margin/RecurringTemplatesTab";
import { formatCurrency } from "@/lib/marginCsv";
import { useSearchParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useIsDesktop } from "@/hooks/use-mobile";
import { expenseSourceLabel, formatDay, sentenceCase } from "@/lib/statusLabels";

interface Expense {
  id: string;
  expense_type: string;
  amount: number;
  expense_date: string;
  vendor: string | null;
  notes: string | null;
  vehicle_id: string | null;
  location_id: string | null;
  source_module: string;
  status: string;
}

import { useMarginFilters } from "./MarginFiltersContext";
import { MarginLoadError } from "./MarginLoadError";
import { describeError } from "@/lib/describeError";
import { localDay } from "@/lib/marginDates";
import { expenseCounts, expenseInScope, uncountedExpenseBadge, uncountedExpenseNote } from "@/lib/marginSummary";

const ALL: string[] = [];

export function ExpensesTab() {
  const { start, end, locationIds = ALL, vehicleIds = ALL } = useMarginFilters();
  const { currentTeam } = useTeam();
  const [periodRows, setPeriodRows] = useState<Expense[]>([]);
  const [vehicleMap, setVehicleMap] = useState<Record<string, string>>({});
  const [vehicleLocations, setVehicleLocations] = useState<Record<string, string | null>>({});
  // The list follows the Locations and Vehicles filters by the summary's own rule (round 9, fable-B R9-1).
  const rows = useMemo(
    () => periodRows.filter((r) => expenseInScope(r, { locationIds, vehicleIds }, vehicleLocations)),
    [periodRows, locationIds, vehicleIds, vehicleLocations],
  );
  // Every expense of the period stays listed, but the count beside the title is the summary's: confirmed only.
  // The others carry their status and one line says what is not counted (round 10, fable-B R10-2, sonnet-B R10-1).
  const countedCount = rows.filter(expenseCounts).length;
  const uncountedNote = uncountedExpenseNote(rows);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  // A failed read is an error with Retry, never an empty list.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const highlight = searchParams.get("highlight");
  const highlightRowRef = useRef<HTMLElement | null>(null);
  const isDesktop = useIsDesktop();

  const refresh = async () => {
    if (!currentTeam?.id) return;
    setLoading(true);
    setLoadError(null);
    const [{ data: exps, error: expsError }, { data: vehs, error: vehsError }] = await Promise.all([
      supabase
        .from("vehicle_expenses")
        .select("id, expense_type, amount, expense_date, vendor, notes, vehicle_id, location_id, source_module, status")
        .eq("team_id", currentTeam.id)
        .gte("expense_date", localDay(start))
        .lte("expense_date", localDay(end))
        .order("expense_date", { ascending: false }),
      supabase.from("vehicles").select("id, make, model, location_id").eq("team_id", currentTeam.id),
    ]);
    if (expsError || vehsError) {
      setLoadError(describeError(expsError || vehsError, "Expenses could not be loaded. Try again."));
      setLoading(false);
      return;
    }
    setPeriodRows((exps || []) as unknown as Expense[]);
    const map: Record<string, string> = {};
    const locations: Record<string, string | null> = {};
    (vehs || []).forEach((v) => {
      map[v.id] = `${v.make} ${v.model}`;
      locations[v.id] = v.location_id ?? null;
    });
    setVehicleMap(map);
    setVehicleLocations(locations);
    setLoading(false);
  };

  useEffect(() => { refresh();   }, [currentTeam?.id, start, end]);

  // Scroll highlighted row into view + clear param after a moment
  useEffect(() => {
    if (!highlight || loading) return;
    const t = setTimeout(() => {
      highlightRowRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 100);
    const clearT = setTimeout(() => {
      setSearchParams((sp) => { sp.delete("highlight"); return sp; }, { replace: true });
    }, 4000);
    return () => { clearTimeout(t); clearTimeout(clearT); };
  }, [highlight, loading, setSearchParams]);

  const tab = searchParams.get("subtab") || "expenses";
  const typeLabel = (r: Expense) => sentenceCase(r.expense_type);
  const vehicleLabel = (r: Expense) => (r.vehicle_id ? vehicleMap[r.vehicle_id] || "—" : "Overhead");
  const highlightClass = (r: Expense) => (r.id === highlight ? "bg-primary/10 ring-2 ring-inset ring-primary/40 transition-all" : "");
  const statusBadge = (r: Expense) => {
    const b = uncountedExpenseBadge(r.status);
    return b ? <Badge variant={b.variant} className="whitespace-nowrap">{b.label}</Badge> : null;
  };
  const amountClass = (r: Expense) => (expenseCounts(r) ? "" : "font-normal text-muted-foreground");
  const highlightRef = (r: Expense) => (el: HTMLElement | null) => { if (r.id === highlight) highlightRowRef.current = el; };

  if (loadError) return <MarginLoadError title="Expenses could not load" message={loadError} onRetry={refresh} />;

  return (
    <Tabs value={tab} onValueChange={(v) => setSearchParams((sp) => { sp.set("subtab", v); return sp; }, { replace: true })}>
      {/* "Logged" and "Recurring": the tab above already says Expenses, so the switch does not repeat it. */}
      <TabsList className="h-auto" aria-label="Expense views">
        <TabsTrigger value="expenses" className="min-h-10 lg:min-h-8">Logged</TabsTrigger>
        <TabsTrigger value="recurring" className="min-h-10 lg:min-h-8">Recurring</TabsTrigger>
      </TabsList>

      <TabsContent value="expenses" className="mt-3">
        <Card variant="flat" className="overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex min-w-0 items-baseline gap-2">
                <CardTitle as="h2" className="text-base">Logged in this period</CardTitle>
                {!loading && rows.length > 0 && (
                  <span className="text-sm text-muted-foreground tabular-nums" data-testid="expenses-count">{countedCount}</span>
                )}
              </div>
              {!loading && uncountedNote && (
                <p className="mt-0.5 text-xs text-muted-foreground">{uncountedNote}</p>
              )}
            </div>
            <Button size="sm" className="min-h-10 shrink-0 lg:min-h-9" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4 mr-2" aria-hidden="true" /> Add expense
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {/* Loading and empty states sit outside the table, so they centre in the visible card. */}
            {loading ? (
              <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">Loading…</p>
            ) : rows.length === 0 ? (
              <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">
                {periodRows.length > 0 ? "No expenses match these filters." : "No expenses in this period."}
              </p>
            ) : isDesktop ? (
              <div className="overflow-x-auto border-t border-border/60">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Vehicle</TableHead>
                      <TableHead>Vendor</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow key={r.id} ref={highlightRef(r)} className={highlightClass(r)}>
                        <TableCell className="whitespace-nowrap tabular-nums">{formatDay(r.expense_date)}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span>{typeLabel(r)}</span>
                            {statusBadge(r)}
                          </div>
                        </TableCell>
                        <TableCell className={cn(!r.vehicle_id && "text-muted-foreground")}>{vehicleLabel(r)}</TableCell>
                        <TableCell>{r.vendor || "—"}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{expenseSourceLabel(r.source_module)}</TableCell>
                        <TableCell className={cn("text-right font-medium tabular-nums", amountClass(r))}>{formatCurrency(r.amount)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              // Phone and tablet: one stacked row per expense; the amount stays in view.
              <ul className="divide-y divide-border/60 border-t border-border/60">
                {rows.map((r) => (
                  <li key={r.id} ref={highlightRef(r)} className={cn("flex items-start justify-between gap-3 px-4 py-3", highlightClass(r))}>
                    <div className="min-w-0">
                      <p className="text-sm font-medium [overflow-wrap:anywhere]">
                        {typeLabel(r)} · <span className={cn(!r.vehicle_id && "font-normal text-muted-foreground")}>{vehicleLabel(r)}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                        <span className="tabular-nums">{formatDay(r.expense_date)}</span>
                        {r.vendor ? ` · ${r.vendor}` : ""} · {expenseSourceLabel(r.source_module)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={cn("text-sm font-semibold tabular-nums", amountClass(r))}>{formatCurrency(r.amount)}</span>
                      {statusBadge(r)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
          <AddExpenseDialog open={open} onOpenChange={setOpen} onCreated={refresh} />
        </Card>
      </TabsContent>

      <TabsContent value="recurring" className="mt-3">
        <RecurringTemplatesTab />
      </TabsContent>
    </Tabs>
  );
}
