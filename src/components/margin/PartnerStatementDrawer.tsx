import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Download, Printer } from "lucide-react";
import { formatCurrency } from "@/lib/marginCsv";
import { buildPartnerStatement, type StatementPayout } from "@/lib/partnerStatement";
import { downloadStatementCsv, printPartnerStatement } from "@/lib/statementExport";
import type { VehiclePartner } from "@/hooks/usePartners";
import { formatDay, payoutStatusBadge } from "@/lib/statusLabels";
import { describeError } from "@/lib/describeError";
import { MarginLoadError } from "./MarginLoadError";

interface FullPayout extends StatementPayout {
  vehicle_id: string;
  booking_id: string;
}

export function PartnerStatementDrawer({
  partner,
  open,
  onOpenChange,
}: {
  partner: VehiclePartner | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { currentTeam } = useTeam();
  const [rows, setRows] = useState<FullPayout[]>([]);
  const [vehicles, setVehicles] = useState<Record<string, string>>({});
  const [bookings, setBookings] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  // A failed read shows an error with a retry, never "No payouts yet" and $0.00 totals (round 4, R4-1).
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open || !partner || !currentTeam?.id) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(null);
      const { data: ps, error: payoutError } = await supabase
        .from("partner_payouts")
        .select("id, status, net_to_partner, gross_rental_base, platform_fee_amount, net_after_fee, paid_at, created_at, vehicle_id, booking_id")
        .eq("team_id", currentTeam.id)
        .eq("partner_id", partner.id)
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (payoutError) {
        setRows([]);
        setLoadError(describeError(payoutError, "The statement could not be read."));
        setLoading(false);
        return;
      }
      const list = (ps ?? []) as unknown as FullPayout[];
      setRows(list);

      const { data: vehs } = await supabase.from("vehicles").select("id, make, model, name").eq("team_id", currentTeam.id);
      if (cancelled) return;
      const vm: Record<string, string> = {};
      (vehs || []).forEach((v: any) => (vm[v.id] = v.name || `${v.make} ${v.model}`));
      setVehicles(vm);

      const bookingIds = Array.from(new Set(list.map((p) => p.booking_id).filter(Boolean)));
      if (bookingIds.length) {
        const { data: bks } = await supabase.from("bookings").select("id, booking_ref").in("id", bookingIds);
        const bm: Record<string, string> = {};
        (bks || []).forEach((b: any) => (bm[b.id] = b.booking_ref || b.id.slice(0, 8)));
        if (cancelled) return;
        setBookings(bm);
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [open, partner?.id, currentTeam?.id, attempt]);

  const statement = useMemo(() => buildPartnerStatement(rows), [rows]);
  const ordered = useMemo(() => [...statement.pending, ...statement.paid, ...statement.voided], [statement]);

  const ctx = {
    partnerName: partner?.name || "Partner",
    vehicleName: (id: string) => vehicles[id] || id,
    bookingRef: (id: string) => bookings[id] || id,
  };

  const handleExport = () => {
    if (!partner) return;
    downloadStatementCsv(statement, rows, ctx);
  };

  const handlePrint = () => {
    if (!partner) return;
    printPartnerStatement(statement, rows, {
      ...ctx,
      operatorName: currentTeam?.name || "Operator",
      operatorLogoUrl: (currentTeam as any)?.logo_url || null,
      rangeLabel: "All-time",
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-2xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{partner?.name || "Partner"}: statement</SheetTitle>
          <SheetDescription>
            {partner?.email || partner?.phone || "Payout history and outstanding balance."}
          </SheetDescription>
        </SheetHeader>

        {loadError ? (
          <div className="mt-4">
            <MarginLoadError surface="card" title="The statement could not load" message={loadError} onRetry={() => setAttempt((n) => n + 1)} />
          </div>
        ) : (
        <>
        <div className="grid grid-cols-1 gap-3 mt-4 sm:grid-cols-3">
          <Tile label="Lifetime paid" value={formatCurrency(statement.totals.lifetimePaid)} />
          <Tile label="Outstanding" value={formatCurrency(statement.totals.outstanding)} amber={statement.totals.outstanding > 0} />
          <Tile label="Voided" value={formatCurrency(statement.totals.voided)} muted />
        </div>

        <div className="flex justify-end gap-2 mt-4">
          <Button size="sm" variant="outline" className="min-h-10 lg:min-h-9" onClick={handlePrint} disabled={!ordered.length}>
            <Printer className="h-4 w-4 mr-2" aria-hidden="true" /> Print / PDF
          </Button>
          <Button size="sm" variant="outline" className="min-h-10 lg:min-h-9" onClick={handleExport} disabled={!ordered.length}>
            <Download className="h-4 w-4 mr-2" aria-hidden="true" /> Export CSV
          </Button>
        </div>

        <div className="mt-3 border rounded-md overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Vehicle</TableHead>
                <TableHead>Booking</TableHead>
                <TableHead className="text-right">To partner</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">Loading…</TableCell></TableRow>
              ) : ordered.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">No payouts yet for this partner.</TableCell></TableRow>
              ) : (
                ordered.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="whitespace-nowrap text-sm tabular-nums">{formatDay(p.created_at)}</TableCell>
                    <TableCell className="text-sm">{vehicles[(p as FullPayout).vehicle_id] || "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm font-mono">{bookings[(p as FullPayout).booking_id] || "—"}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatCurrency(p.net_to_partner)}</TableCell>
                    <TableCell><Badge variant={payoutStatusBadge(p.status).variant} className="whitespace-nowrap">{payoutStatusBadge(p.status).label}</Badge></TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
        </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Tile({ label, value, amber, muted }: { label: string; value: string; amber?: boolean; muted?: boolean }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${amber ? "text-warning-text" : muted ? "text-muted-foreground" : ""}`}>{value}</div>
    </div>
  );
}
