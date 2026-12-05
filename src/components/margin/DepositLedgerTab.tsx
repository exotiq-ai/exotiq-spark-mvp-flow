import { useEffect, useMemo, useState } from "react";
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
import { InlineList } from "@/components/common/InlineList";
import { bookingInScope, staleDepositBookingIds, staleDepositCutoff, STALE_DEPOSIT_DAYS } from "@/lib/marginSummary";

const ALL: string[] = [];

/** The booking behind a deposit: its car and source decide the Locations, Vehicles and Sources filters. */
interface DepositBooking {
  vehicle_id: string | null;
  booking_source: string | null;
}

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
  const { start, end, locationIds = ALL, vehicleIds = ALL, sources = ALL } = useMarginFilters();
  const [periodRows, setPeriodRows] = useState<DepositRow[]>([]);
  // Deposits held over a week, whatever the period and filters: the attention strip counts these, so the tab it
  // opens lists them above the period's ledger (round 10, sonnet-B R10-2). A held deposit is a state, not an event.
  const [staleRows, setStaleRows] = useState<DepositRow[]>([]);
  const [bookingsById, setBookingsById] = useState<Record<string, DepositBooking>>({});
  const [vehicleLocations, setVehicleLocations] = useState<Record<string, string | null>>({});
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
      // Overlap-based: any deposit whose booking window intersects the filter range. Beside it, the held deposit
      // payments the attention strip counts (the same query and cutoff).
      // The view is not in the generated types; one cast, shared by both reads of it.
      const ledgerView = () => supabase.from("deposit_ledger" as any);
      const [{ data, error }, staleRes] = await Promise.all([
        ledgerView()
          .select("*")
          .eq("team_id", currentTeam.id)
          .lte("start_date", end.toISOString())
          .gte("end_date", start.toISOString())
          .order("start_date", { ascending: false }),
        supabase
          .from("payments")
          .select("booking_id")
          .eq("team_id", currentTeam.id)
          .eq("payment_type", "deposit")
          .eq("payment_status", "held")
          .lte("transaction_date", staleDepositCutoff()),
      ]);
      if (cancelled) return;
      const staleIds = staleRes.error ? [] : staleDepositBookingIds((staleRes.data ?? []) as { booking_id: string | null }[]);
      const staleLedger = staleIds.length
        ? await ledgerView()
            .select("*")
            .eq("team_id", currentTeam.id)
            .in("booking_id", staleIds)
            .order("start_date", { ascending: true })
        : { data: [], error: null };
      if (cancelled) return;
      const ledger = error ? [] : ((data ?? []) as unknown as DepositRow[]);
      // The ledger view has no car or source, so the rows' bookings are read for the filters (round 9,
      // fable-B R9-1): a deposit is shown when its booking is one the period summary counts.
      const [bookingRes, vehicleRes] = ledger.length
        ? await Promise.all([
            supabase.from("bookings").select("id, vehicle_id, booking_source").in("id", ledger.map((r) => r.booking_id)),
            supabase.from("vehicles").select("id, location_id").eq("team_id", currentTeam.id),
          ])
        : [{ data: [], error: null }, { data: [], error: null }];
      if (cancelled) return;
      const failure = error ?? staleRes.error ?? staleLedger.error ?? bookingRes.error ?? vehicleRes.error;
      if (failure) {
        setLoadError(describeError(failure, "The deposit ledger could not be read."));
        setPeriodRows([]);
        setStaleRows([]);
      } else {
        const byId: Record<string, DepositBooking> = {};
        ((bookingRes.data ?? []) as ({ id: string } & DepositBooking)[]).forEach((b) => {
          byId[b.id] = { vehicle_id: b.vehicle_id, booking_source: b.booking_source };
        });
        const locations: Record<string, string | null> = {};
        ((vehicleRes.data ?? []) as { id: string; location_id: string | null }[]).forEach((v) => {
          locations[v.id] = v.location_id;
        });
        setLoadError(null);
        setBookingsById(byId);
        setVehicleLocations(locations);
        setPeriodRows(ledger);
        setStaleRows((staleLedger.data ?? []) as unknown as DepositRow[]);
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [currentTeam?.id, start, end, attempt]);

  const rows = useMemo(
    () =>
      periodRows.filter((r) =>
        bookingInScope(
          bookingsById[r.booking_id] ?? { vehicle_id: null, booking_source: null },
          { locationIds, vehicleIds, sources },
          vehicleLocations,
        ),
      ),
    [periodRows, bookingsById, vehicleLocations, locationIds, vehicleIds, sources],
  );
  // A deposit held over 7 days is listed once, in the held group, even when its booking overlaps the period
  // (round 11, sonnet-B R11-3).
  const periodList = useMemo(() => {
    const held = new Set(staleRows.map((r) => r.booking_id));
    return rows.filter((r) => !held.has(r.booking_id));
  }, [rows, staleRows]);

  const period = (r: DepositRow) => `${formatDay(r.start_date)} – ${formatDay(r.end_date)}`;
  const bookingBadge = (r: DepositRow) => {
    const b = recordStatusBadge(r.booking_status);
    return <Badge variant={b.variant} className="whitespace-nowrap">{b.label}</Badge>;
  };
  const depositBadge = (r: DepositRow) => {
    const b = depositStatusBadge(r.security_deposit_status);
    return <Badge variant={b.variant} className="whitespace-nowrap">{b.label}</Badge>;
  };

  // One deposit list, used for the held group and for the period's ledger.
  const ledgerRows = (list: DepositRow[]) =>
    isDesktop ? (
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
                {list.map((r) => (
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
            {list.map((r) => (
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
    );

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
            <MarginLoadError surface="card" title="Deposits could not load" message={loadError} onRetry={() => setAttempt((n) => n + 1)} />
          </div>
        ) : (
          <>
            {staleRows.length > 0 && (
              <section aria-labelledby="deposits-held-over">
                <h3 id="deposits-held-over" className="px-6 pb-2 text-sm font-medium">
                  <InlineList items={[`Held over ${STALE_DEPOSIT_DAYS} days`, <span className="font-normal text-muted-foreground">all periods</span>]} />
                </h3>
                {ledgerRows(staleRows)}
              </section>
            )}
            {staleRows.length > 0 && (
              <h3 className="border-t border-border/60 px-6 pb-2 pt-3 text-sm font-medium">In this period</h3>
            )}
            {periodList.length === 0 ? (
              <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">
                {rows.length > 0
                  ? "No other deposits in this period."
                  : periodRows.length > 0
                    ? "No deposits match these filters."
                    : "No deposits tracked in this period."}
              </p>
            ) : (
              ledgerRows(periodList)
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
