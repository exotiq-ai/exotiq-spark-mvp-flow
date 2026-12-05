import { Fragment, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Download, ArrowUpDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { toCsv, downloadCsv, formatCurrency, formatCurrencyCompact, formatPercent } from "@/lib/marginCsv";
import { useMarginData, countsForRevenue } from "./useMarginData";
import { VehiclePnLRowDetail } from "./VehiclePnLRowDetail";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useIsDesktop } from "@/hooks/use-mobile";

interface Row {
  vehicle_id: string;
  vehicle_name: string;
  bookings: number;
  gross: number;
  fees: number;
  net: number;
  expenses: number;
  payouts: number;
  operator_net: number;
  margin_pct: number;
}

type SortKey = keyof Row;

/** Shown as columns from xl only. */
const XL_ONLY = "hidden xl:table-cell";

const zeroOr = (value: number, formatted: string) =>
  value === 0 ? <span className="text-muted-foreground/50">—</span> : formatted;

/** A margin is a share of gross: with nothing booked there is none to show (a car with costs only). */
const marginText = (pct: number, gross: number) => (gross > 0 ? formatPercent(pct) : "—");

const marginTone = (pct: number, hasCosts: boolean) => {
  if (!hasCosts) return "text-muted-foreground/60";
  if (pct < 0) return "text-destructive-text";
  if (pct < 10) return "text-warning-text";
  if (pct < 30) return "text-foreground";
  return "text-success-text";
};

export function VehiclePnLTable() {
  const { currentTeam } = useTeam();
  const { bookings, expenses, payouts, loading, error } = useMarginData();
  const [vehicleNames, setVehicleNames] = useState<Record<string, string>>({});
  const [sortKey, setSortKey] = useState<SortKey>("operator_net");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (!currentTeam?.id) return;
    supabase.from("vehicles").select("id, make, model").eq("team_id", currentTeam.id).then(({ data }) => {
      const m: Record<string, string> = {};
      (data || []).forEach((v: any) => { m[v.id] = `${v.make} ${v.model}`; });
      setVehicleNames(m);
    });
  }, [currentTeam?.id]);

  const rows = useMemo<Row[]>(() => {
    const map = new Map<string, Row>();
    // A car with costs but no booking in the period is a row too: the Total row then counts every vehicle
    // expense and payout the summary above it counts (round 11 sweep, class d).
    const rowFor = (id: string) => {
      const r =
        map.get(id) ||
        { vehicle_id: id, vehicle_name: vehicleNames[id] || "Vehicle", bookings: 0, gross: 0, fees: 0, net: 0, expenses: 0, payouts: 0, operator_net: 0, margin_pct: 0 };
      map.set(id, r);
      return r;
    };
    bookings
      .filter((b) => countsForRevenue(b.status) && b.vehicle_id)
      .forEach((b) => {
        const id = b.vehicle_id!;
        const r = rowFor(id);
        r.bookings += 1;
        r.gross += Number(b.total_value || 0);
        r.fees += Number(b.platform_fee_amount || 0);
      });
    expenses
      .filter((e) => e.vehicle_id)
      .forEach((e) => {
        rowFor(e.vehicle_id!).expenses += Number(e.amount || 0) - Number(e.reimbursed_amount || 0);
      });
    payouts
      .filter((p) => p.vehicle_id && p.status !== "voided" && p.status !== "cancelled")
      .forEach((p) => {
        rowFor(p.vehicle_id!).payouts += Number(p.net_to_partner || 0);
      });
    const out = Array.from(map.values()).map((r) => {
      r.net = r.gross - r.fees;
      r.operator_net = r.net - r.expenses - r.payouts;
      r.margin_pct = r.gross > 0 ? (r.operator_net / r.gross) * 100 : 0;
      return r;
    });
    const dir = sortDir === "asc" ? 1 : -1;
    out.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === "string" && typeof bv === "string") return av.localeCompare(bv) * dir;
      return (Number(av) - Number(bv)) * dir;
    });
    return out;
  }, [bookings, expenses, payouts, vehicleNames, sortKey, sortDir]);

  const totals = useMemo(() => {
    return rows.reduce(
      (t, r) => {
        t.bookings += r.bookings;
        t.gross += r.gross;
        t.fees += r.fees;
        t.net += r.net;
        t.expenses += r.expenses;
        t.payouts += r.payouts;
        t.operator_net += r.operator_net;
        return t;
      },
      { bookings: 0, gross: 0, fees: 0, net: 0, expenses: 0, payouts: 0, operator_net: 0 },
    );
  }, [rows]);
  const totalMarginPct = totals.gross > 0 ? (totals.operator_net / totals.gross) * 100 : 0;
  const totalHasCosts = totals.expenses + totals.payouts + totals.fees > 0;

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(k); setSortDir("desc"); }
  };

  const handleExport = () => {
    const csv = toCsv(rows as any, [
      { key: "vehicle_name", label: "Vehicle" },
      { key: "bookings", label: "Bookings" },
      { key: "gross", label: "Gross" },
      { key: "fees", label: "Platform Fees" },
      { key: "net", label: "Net" },
      { key: "expenses", label: "Expenses" },
      { key: "payouts", label: "Partner Payouts" },
      { key: "operator_net", label: "Operator Net" },
      { key: "margin_pct", label: "Margin %" },
    ]);
    downloadCsv(`vehicle-pnl-${Date.now()}.csv`, csv);
  };

  const SORT_LABELS: Partial<Record<SortKey, string>> = {
    vehicle_name: "Vehicle",
    bookings: "Bookings",
    gross: "Gross",
    fees: "Fees",
    net: "Net",
    expenses: "Expenses",
    payouts: "Payouts",
    operator_net: "Operator net",
    margin_pct: "Margin",
  };

  const SortHead = ({ k, align = "right", className }: { k: SortKey; align?: "left" | "right"; className?: string }) => {
    const active = sortKey === k;
    return (
      <TableHead
        aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
        className={cn("px-2 py-1", align === "right" ? "text-right" : "", className)}
      >
        <button
          type="button"
          onClick={() => toggleSort(k)}
          className={cn(
            "inline-flex min-h-8 items-center gap-1 rounded-sm text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            active && "text-foreground",
          )}
        >
          {SORT_LABELS[k]}{" "}
          <ArrowUpDown className={cn("h-3 w-3 transition-opacity", active ? "opacity-100" : "opacity-0 group-hover/thead:opacity-60")} aria-hidden="true" />
        </button>
      </TableHead>
    );
  };

  const fmt = formatCurrencyCompact;
  const toggleRow = (id: string) => setExpandedId((open) => (open === id ? null : id));
  const detail = (r: Row) => (
    <VehiclePnLRowDetail
      vehicleId={r.vehicle_id}
      vehicleName={r.vehicle_name}
      bookings={bookings}
      expenses={expenses}
      payouts={payouts}
      totals={{ gross: r.gross, net: r.net, operator_net: r.operator_net, margin_pct: r.margin_pct }}
    />
  );

  return (
    <Card variant="flat" className="overflow-hidden">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle as="h2" className="text-base">Per-vehicle P&L</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Ranked by operator net. Open a vehicle to see the bookings, expenses and payouts behind the number.
          </p>
        </div>
        {/* Shown only when there is something to export: no disabled button on an empty period. */}
        {rows.length > 0 && (
          <Button size="sm" variant="outline" className="min-h-10 shrink-0 lg:min-h-9" onClick={handleExport}>
            <Download className="h-4 w-4 mr-2" aria-hidden="true" /> CSV
          </Button>
        )}
      </CardHeader>
      <CardContent className="p-0">
        {/* Loading and empty states sit outside the table: as a cell they were as wide as the table, so on a
            phone the sentence started off-screen ("No vehicle"). The table is drawn only when it has rows. */}
        {loading ? (
          <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">Loading…</p>
        ) : error ? (
          // The error and its Retry are stated once, above the tabs; this card says only that it has no rows.
          <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">
            The figures could not be loaded. Use Try again above.
          </p>
        ) : rows.length === 0 ? (
          // The one empty state of this tab: nothing is drawn under it (no charts, no second note).
          <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">
            No vehicle activity in this period. Change the period or the filters to see revenue, expenses and
            vehicle rankings here.
          </p>
        ) : isDesktop ? (
          <div className="max-h-[560px] overflow-auto border-t border-border/60">
            <Table>
              <TableHeader className="sticky top-0 bg-card z-20 shadow-[0_1px_0_0_hsl(var(--border))] group/thead">
                <TableRow>
                  <SortHead k="vehicle_name" align="left" className="sticky left-0 bg-card z-30 min-w-[160px] xl:min-w-[200px]" />
                  <SortHead k="bookings" />
                  <SortHead k="gross" />
                  {/* Fees and Net are columns from xl; below it Gross, costs and the answer fit beside the sidebar
                      (page 720 px) and both figures are in the vehicle's detail (round 11 sweep, class b). */}
                  <SortHead k="fees" className={XL_ONLY} />
                  <SortHead k="net" className={XL_ONLY} />
                  <SortHead k="expenses" />
                  <SortHead k="payouts" />
                  <SortHead k="operator_net" className="border-l border-border/60" />
                  <SortHead k="margin_pct" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => {
                  const hasCosts = r.expenses + r.payouts + r.fees > 0;
                  const isOpen = expandedId === r.vehicle_id;
                  const rowBg = isOpen ? "bg-muted/40" : "bg-background";
                  return (
                    <Fragment key={r.vehicle_id}>
                      <TableRow
                        className={cn("cursor-pointer hover:bg-muted/50 group", isOpen && "bg-muted/40")}
                        onClick={() => toggleRow(r.vehicle_id)}
                      >
                        <TableCell className={cn("font-medium sticky left-0 z-10 min-w-[160px] whitespace-nowrap group-hover:bg-muted/50 xl:min-w-[200px]", rowBg)} title={r.vehicle_name}>
                          {/* The row click is a mouse shortcut; this button is the keyboard and screen-reader control. */}
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            aria-label={`${isOpen ? "Hide" : "Show"} the detail for ${r.vehicle_name}`}
                            onClick={(e) => { e.stopPropagation(); toggleRow(r.vehicle_id); }}
                            className="inline-flex items-center gap-1.5 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <ChevronRight className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform shrink-0", isOpen && "rotate-90")} aria-hidden="true" />
                            <span className="truncate max-w-[220px]">{r.vehicle_name}</span>
                          </button>
                        </TableCell>
                        <TableCell className="text-right tabular-nums px-2">{r.bookings}</TableCell>
                        <TableCell className="text-right tabular-nums px-2" title={formatCurrency(r.gross)}>{fmt(r.gross)}</TableCell>
                        <TableCell className={cn(XL_ONLY, "text-right tabular-nums text-muted-foreground px-2")} title={formatCurrency(r.fees)}>{zeroOr(r.fees, fmt(r.fees))}</TableCell>
                        <TableCell className={cn(XL_ONLY, "text-right tabular-nums px-2")} title={formatCurrency(r.net)}>{fmt(r.net)}</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground px-2" title={formatCurrency(r.expenses)}>{zeroOr(r.expenses, fmt(r.expenses))}</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground px-2" title={formatCurrency(r.payouts)}>{zeroOr(r.payouts, fmt(r.payouts))}</TableCell>
                        <TableCell className={cn("text-right tabular-nums font-semibold border-l border-border/60 px-2", r.operator_net < 0 && "text-destructive-text")} title={formatCurrency(r.operator_net)}>{fmt(r.operator_net)}</TableCell>
                        <TableCell className={cn("text-right tabular-nums font-medium px-2", marginTone(r.margin_pct, hasCosts && r.gross > 0))}>{marginText(r.margin_pct, r.gross)}</TableCell>
                      </TableRow>
                      {isOpen && (
                        <TableRow key={`${r.vehicle_id}-detail`} className="hover:bg-transparent">
                          <TableCell colSpan={9} className="p-0">{detail(r)}</TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
              <tfoot className="sticky bottom-0 bg-muted z-20 border-t">
                <tr className="text-sm">
                  <td className="p-2 font-semibold sticky left-0 bg-muted z-10 whitespace-nowrap">Total ({rows.length})</td>
                  <td className="p-2 text-right tabular-nums font-medium">{totals.bookings}</td>
                  <td className="p-2 text-right tabular-nums font-medium" title={formatCurrency(totals.gross)}>{fmt(totals.gross)}</td>
                  <td className={cn(XL_ONLY, "p-2 text-right tabular-nums text-muted-foreground")} title={formatCurrency(totals.fees)}>{zeroOr(totals.fees, fmt(totals.fees))}</td>
                  <td className={cn(XL_ONLY, "p-2 text-right tabular-nums font-medium")} title={formatCurrency(totals.net)}>{fmt(totals.net)}</td>
                  <td className="p-2 text-right tabular-nums text-muted-foreground" title={formatCurrency(totals.expenses)}>{zeroOr(totals.expenses, fmt(totals.expenses))}</td>
                  <td className="p-2 text-right tabular-nums text-muted-foreground" title={formatCurrency(totals.payouts)}>{zeroOr(totals.payouts, fmt(totals.payouts))}</td>
                  <td className={cn("p-2 text-right tabular-nums font-bold border-l border-border/60", totals.operator_net < 0 && "text-destructive-text")} title={formatCurrency(totals.operator_net)}>{fmt(totals.operator_net)}</td>
                  <td className={cn("p-2 text-right tabular-nums font-semibold", marginTone(totalMarginPct, totalHasCosts && totals.gross > 0))}>{marginText(totalMarginPct, totals.gross)}</td>
                </tr>
              </tfoot>
            </Table>
          </div>
        ) : (
          // Phone and tablet: one stacked row per vehicle. The answer (operator net, margin) on the right,
          // what it is made of underneath; nothing scrolls sideways.
          <div className="border-t border-border/60">
            <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-2">
              <span className="text-xs text-muted-foreground" id="pnl-sort-label">Sort by</span>
              <Select value={sortKey} onValueChange={(v) => { setSortKey(v as SortKey); setSortDir(v === "vehicle_name" ? "asc" : "desc"); }}>
                <SelectTrigger className="h-10 w-[180px]" aria-labelledby="pnl-sort-label"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
                    <SelectItem key={k} value={k}>{SORT_LABELS[k]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <ul className="divide-y divide-border/60">
              {rows.map((r) => {
                const hasCosts = r.expenses + r.payouts + r.fees > 0;
                const isOpen = expandedId === r.vehicle_id;
                return (
                  <li key={r.vehicle_id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleRow(r.vehicle_id)}
                      className={cn(
                        "flex min-h-11 w-full items-start gap-2 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                        isOpen && "bg-muted/40",
                      )}
                    >
                      <ChevronRight className={cn("mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium [overflow-wrap:anywhere]">{r.vehicle_name}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
                          {r.bookings} {r.bookings === 1 ? "booking" : "bookings"} · Gross {fmt(r.gross)}
                        </span>
                        <span className="block text-xs text-muted-foreground tabular-nums">
                          Fees {r.fees === 0 ? "—" : fmt(r.fees)} · Expenses {r.expenses === 0 ? "—" : fmt(r.expenses)} · Payouts {r.payouts === 0 ? "—" : fmt(r.payouts)}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className={cn("block text-sm font-semibold tabular-nums", r.operator_net < 0 && "text-destructive-text")}>{fmt(r.operator_net)}</span>
                        <span className={cn("block text-xs font-medium tabular-nums", marginTone(r.margin_pct, hasCosts && r.gross > 0))}>{marginText(r.margin_pct, r.gross)}</span>
                      </span>
                    </button>
                    {isOpen && detail(r)}
                  </li>
                );
              })}
            </ul>
            <div className="flex items-start justify-between gap-3 border-t bg-muted px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-semibold">Total ({rows.length})</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {totals.bookings} {totals.bookings === 1 ? "booking" : "bookings"} · Gross {fmt(totals.gross)}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className={cn("font-bold tabular-nums", totals.operator_net < 0 && "text-destructive-text")}>{fmt(totals.operator_net)}</p>
                <p className={cn("text-xs font-semibold tabular-nums", marginTone(totalMarginPct, totalHasCosts && totals.gross > 0))}>{marginText(totalMarginPct, totals.gross)}</p>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
