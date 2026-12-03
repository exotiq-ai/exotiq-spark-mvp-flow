import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/marginCsv";
import { useMarginFilters } from "./MarginFiltersContext";
import { useIsDesktop } from "@/hooks/use-mobile";
import { depositStatusBadge, formatDay, recordStatusBadge } from "@/lib/statusLabels";
import { describeError } from "@/lib/describeError";
import { MarginLoadError } from "./MarginLoadError";

interface DepositRow {
  booking_id: string;
  customer_name: string;
  deposit_held: number;
  security_deposit_status: string;
  start_date: string;
  end_date: string;
  booking_status: string;
}

export function DepositLedgerTab() {
  const { currentTeam } = useTeam();
  const { start, end } = useMarginFilters();
  const [rows, setRows] = useState<DepositRow[]>([]);
  const [loading, setLoading] = useState(true);
  // A failed read is an error with a retry, never "No deposits tracked" (round 4, R4-1).
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (!currentTeam?.id) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      // Overlap-based: any deposit whose booking window intersects the filter range
      const { data, error } = await supabase
        .from("deposit_ledger" as any)
        .select("*")
        .eq("team_id", currentTeam.id)
        .lte("start_date", end.toISOString())
        .gte("end_date", start.toISOString())
        .order("start_date", { ascending: false });
      if (cancelled) return;
      if (error) {
        setLoadError(describeError(error, "The deposit ledger could not be read."));
        setRows([]);
      } else {
        setLoadError(null);
        setRows((data ?? []) as unknown as DepositRow[]);
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [currentTeam?.id, start, end, attempt]);

  const period = (r: DepositRow) => `${formatDay(r.start_date)} – ${formatDay(r.end_date)}`;
  const bookingBadge = (r: DepositRow) => {
    const b = recordStatusBadge(r.booking_status);
    return <Badge variant={b.variant} className="whitespace-nowrap">{b.label}</Badge>;
  };
  const depositBadge = (r: DepositRow) => {
    const b = depositStatusBadge(r.security_deposit_status);
    return <Badge variant={b.variant} className="whitespace-nowrap">{b.label}</Badge>;
  };

  return (
    <Card variant="flat" className="overflow-hidden">
      <CardHeader>
        <CardTitle as="h2" className="text-base">Deposit ledger</CardTitle>
        <p className="text-xs text-muted-foreground">Deposits are held funds, never counted as revenue. Returns to the customer do not affect margin. Withholdings flow to the operator only.</p>
      </CardHeader>

      <CardContent className="p-0">
        {/* Loading and empty states sit outside the table, so they centre in the visible card. */}
        {loading ? (
          <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">Loading…</p>
        ) : loadError ? (
          <div className="border-t border-border/60 px-4 pt-4">
            <MarginLoadError title="Deposits could not load" message={loadError} onRetry={() => setAttempt((n) => n + 1)} />
          </div>
        ) : rows.length === 0 ? (
          <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">
            No deposits tracked in this period.
          </p>
        ) : isDesktop ? (
          <div className="overflow-x-auto border-t border-border/60">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>Booking status</TableHead>
                  <TableHead>Deposit status</TableHead>
                  <TableHead className="text-right">Held amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.booking_id}>
                    <TableCell>{r.customer_name}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm text-muted-foreground tabular-nums">{period(r)}</TableCell>
                    <TableCell>{bookingBadge(r)}</TableCell>
                    <TableCell>{depositBadge(r)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatCurrency(r.deposit_held)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          // Phone and tablet: one stacked row per deposit; the held amount and its status stay in view.
          <ul className="divide-y divide-border/60 border-t border-border/60">
            {rows.map((r) => (
              <li key={r.booking_id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium [overflow-wrap:anywhere]">{r.customer_name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{period(r)}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    Booking {bookingBadge(r)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-sm font-semibold tabular-nums">{formatCurrency(r.deposit_held)}</span>
                  {depositBadge(r)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
