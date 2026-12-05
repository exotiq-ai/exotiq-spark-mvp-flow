import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Plus, Pencil, PowerOff } from "lucide-react";
import { usePartners, type VehiclePartner } from "@/hooks/usePartners";
import { PartnerDialog } from "./PartnerDialog";
import { PartnerStatementDrawer } from "./PartnerStatementDrawer";
import { formatCurrency } from "@/lib/marginCsv";
import { toast } from "sonner";
import { describeError } from "@/lib/describeError";
import { useConfirmDialog } from "./useConfirmDialog";
import { useIsDesktop } from "@/hooks/use-mobile";
import { payoutMethodLabel } from "@/lib/statusLabels";
import { cn } from "@/lib/utils";
import { MarginLoadError } from "./MarginLoadError";
import { InlineList } from "@/components/common/InlineList";

interface PartnerStats {
  activeVehicles: number;
  lifetimePaid: number;
  outstanding: number;
}

/** The desktop table's actions column: as narrow as its two buttons, and pinned to the right edge. */
const ACTIONS_CELL = "sticky right-0 w-px whitespace-nowrap bg-card";
/** Contact and Payout method are columns from 2xl; below it they are the second line under the name. */
const WIDE_ONLY = "hidden 2xl:table-cell";

export function PartnersTab() {
  const { partners, loading, deactivate } = usePartners();
  const { currentTeam } = useTeam();
  const [stats, setStats] = useState<Record<string, PartnerStats>>({});
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<VehiclePartner | null>(null);
  const [statementOpen, setStatementOpen] = useState(false);
  const [statementPartner, setStatementPartner] = useState<VehiclePartner | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const isDesktop = useIsDesktop();
  // A failed read is an error with Retry, never "$0.00 paid".
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!currentTeam?.id) return;
    (async () => {
      setLoadError(null);
      const [{ data: vehs, error: vehsError }, { data: payouts, error: payoutsError }] = await Promise.all([
        supabase.from("vehicles").select("id, partner_id").eq("team_id", currentTeam.id),
        supabase
          .from("partner_payouts")
          .select("partner_id, net_to_partner, status")
          .eq("team_id", currentTeam.id),
      ]);
      if (vehsError || payoutsError) {
        setLoadError(describeError(vehsError || payoutsError, "Partner totals could not be loaded. Try again."));
        return;
      }
      const m: Record<string, PartnerStats> = {};
      (vehs || []).forEach((v: any) => {
        if (!v.partner_id) return;
        m[v.partner_id] = m[v.partner_id] || { activeVehicles: 0, lifetimePaid: 0, outstanding: 0 };
        m[v.partner_id].activeVehicles += 1;
      });
      (payouts || []).forEach((p: any) => {
        m[p.partner_id] = m[p.partner_id] || { activeVehicles: 0, lifetimePaid: 0, outstanding: 0 };
        const amt = Number(p.net_to_partner) || 0;
        if (p.status === "paid") m[p.partner_id].lifetimePaid += amt;
        else if (p.status === "pending" || p.status === "scheduled") m[p.partner_id].outstanding += amt;
      });
      setStats(m);
    })();
  }, [currentTeam?.id, partners, attempt]);

  const sorted = useMemo(
    () => [...partners].sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name)),
    [partners]
  );

  const handleDeactivate = async (p: VehiclePartner) => {
    const ok = await confirm({
      title: `Deactivate ${p.name}?`,
      description:
        "Vehicles assigned to them will keep their assignment, but future payouts won't be auto-generated.",
      confirmLabel: "Deactivate partner",
      destructive: true,
    });
    if (!ok) return;
    try {
      await deactivate(p.id);
      toast.success("Partner deactivated");
    } catch (e: unknown) {
      toast.error(describeError(e, "Could not deactivate the partner"));
    }
  };

  const statsFor = (p: VehiclePartner) => stats[p.id] || { activeVehicles: 0, lifetimePaid: 0, outstanding: 0 };
  const openStatement = (p: VehiclePartner) => { setStatementPartner(p); setStatementOpen(true); };

  const statusBadge = (p: VehiclePartner) => (
    <Badge variant={p.is_active ? "success" : "neutral"}>{p.is_active ? "Active" : "Inactive"}</Badge>
  );

  // Edit and deactivate, shared by the table and the stacked rows. Compact sizes start at lg.
  const rowActions = (p: VehiclePartner) => (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="h-10 w-10 p-0 lg:h-9 lg:w-9"
        aria-label={`Edit partner ${p.name}`}
        title="Edit partner"
        onClick={() => { setEditing(p); setDialogOpen(true); }}
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
      {p.is_active && (
        <Button
          size="sm"
          variant="ghost"
          className="h-10 w-10 p-0 lg:h-9 lg:w-9"
          aria-label={`Deactivate partner ${p.name}`}
          title="Deactivate partner"
          onClick={() => handleDeactivate(p)}
        >
          <PowerOff className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      )}
    </>
  );

  if (loadError) return <MarginLoadError title="Partners could not load" message={loadError} onRetry={() => setAttempt((n) => n + 1)} />;

  return (
    <>
      <Card variant="flat" className="overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle as="h2" className="text-base">Vehicle partners</CardTitle>
          <Button size="sm" className="min-h-10 lg:min-h-9" onClick={() => { setEditing(null); setDialogOpen(true); }}>
            <Plus className="h-4 w-4 mr-2" aria-hidden="true" /> New partner
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {/* Loading and empty states sit outside the table, so they centre in the visible card. */}
          {loading ? (
            <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">Loading…</p>
          ) : sorted.length === 0 ? (
            <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">
              No partners yet. Add one to start tracking vehicle splits.
            </p>
          ) : isDesktop ? (
            // The actions column never clips (round 7, opus-B R7-1): cells are a little narrower, long names and
            // contacts truncate (the full text is in the title), and the actions cell is pinned to the right edge
            // so Edit and Deactivate stay in view even when a narrow desktop makes the table scroll sideways.
            // Below 2xl (a page up to about 1230 px beside the sidebar) the contact and payout method are a muted
            // second line under the name, so the name keeps the width and the card does not scroll; from 2xl Name
            // and Contact are columns that share the spare width (round 9, fable-B R9-2, R9-3, opus-B R9-1).
            <div className="overflow-x-auto border-t border-border/60" data-testid="partners-table">
              <Table className="[&_td]:px-3 [&_th]:px-3">
                <TableHeader>
                  <TableRow>
                    <TableHead className="whitespace-nowrap">Name</TableHead>
                    <TableHead className={cn(WIDE_ONLY, "whitespace-nowrap")}>Contact</TableHead>
                    <TableHead className={cn(WIDE_ONLY, "whitespace-nowrap")}>Payout method</TableHead>
                    <TableHead className="whitespace-nowrap text-right">Vehicles</TableHead>
                    <TableHead className="whitespace-nowrap text-right">Lifetime paid</TableHead>
                    <TableHead className="whitespace-nowrap text-right">Outstanding</TableHead>
                    <TableHead className="w-px whitespace-nowrap">Status</TableHead>
                    <TableHead className={ACTIONS_CELL}><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sorted.map((p) => {
                    const s = statsFor(p);
                    return (
                      <TableRow key={p.id} className="group cursor-pointer hover:bg-muted/40" onClick={() => openStatement(p)}>
                        {/* The name takes whatever width the other columns leave (w-full, with max-w-0 so its text
                            never widens the table). Below 2xl a long name wraps to a second line and is never cut
                            (at 1024 px beside the sidebar the column is about 190 px); from 2xl it shares the width
                            with Contact, 55 : 45, and truncates only when there is no room. */}
                        <TableCell className="w-full min-w-[10rem] max-w-0 font-medium 2xl:w-[55%] 2xl:whitespace-nowrap">
                          {/* The row click is a mouse shortcut; this button is the keyboard and screen-reader way in. */}
                          <button
                            type="button"
                            className="block max-w-full rounded-sm text-left [overflow-wrap:anywhere] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring 2xl:truncate"
                            aria-label={`Open statement for ${p.name}`}
                            title={p.name}
                            onClick={(e) => { e.stopPropagation(); openStatement(p); }}
                          >
                            {p.name}
                          </button>
                          <InlineList
                            className="mt-0.5 text-xs font-normal text-muted-foreground 2xl:hidden"
                            items={[
                              p.email || p.phone ? (
                                <span className="block truncate" title={p.email || p.phone || undefined}>{p.email || p.phone}</span>
                              ) : null,
                              p.payout_method ? payoutMethodLabel(p.payout_method) : null,
                            ]}
                          />
                        </TableCell>
                        <TableCell
                          className={cn(WIDE_ONLY, "max-w-0 truncate text-sm text-muted-foreground 2xl:w-[45%]")}
                          title={p.email || p.phone || undefined}
                        >
                          {p.email || p.phone || "—"}
                        </TableCell>
                        <TableCell className={cn(WIDE_ONLY, "text-sm")}>{payoutMethodLabel(p.payout_method)}</TableCell>
                        <TableCell className="text-right tabular-nums">{s.activeVehicles}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatCurrency(s.lifetimePaid)}</TableCell>
                        {/* Amber only while something is owed; $0.00 is not a warning. */}
                        <TableCell className={cn("text-right tabular-nums", s.outstanding > 0 && "font-medium text-warning-text")}>
                          {formatCurrency(s.outstanding)}
                        </TableCell>
                        <TableCell>{statusBadge(p)}</TableCell>
                        <TableCell
                          className={cn(ACTIONS_CELL, "text-right group-hover:bg-[linear-gradient(hsl(var(--muted)/0.4),hsl(var(--muted)/0.4))]")}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {rowActions(p)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            // Phone and tablet: one stacked row per partner, with what is owed and the actions in view.
            <ul className="divide-y divide-border/60 border-t border-border/60">
              {sorted.map((p) => {
                const s = statsFor(p);
                return (
                  <li key={p.id} className="flex items-start gap-2 px-4 py-3">
                    <button
                      type="button"
                      className="min-h-11 min-w-0 flex-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={`Open statement for ${p.name}`}
                      onClick={() => openStatement(p)}
                    >
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-medium [overflow-wrap:anywhere]">{p.name}</span>
                        {statusBadge(p)}
                      </span>
                      {/* "a · b" lines through the shared list, so a wrapped line never ends on a dot
                          (round 6, fable-B R6-6). */}
                      {p.email || p.phone || p.payout_method ? (
                        <InlineList
                          className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]"
                          items={[p.email || p.phone, p.payout_method ? payoutMethodLabel(p.payout_method) : null]}
                        />
                      ) : (
                        <span className="mt-0.5 block text-xs text-muted-foreground">No contact details</span>
                      )}
                      <InlineList
                        className="mt-1 text-xs text-muted-foreground tabular-nums"
                        items={[
                          `${s.activeVehicles} ${s.activeVehicles === 1 ? "vehicle" : "vehicles"}`,
                          `${formatCurrency(s.lifetimePaid)} paid`,
                          <span className={cn(s.outstanding > 0 && "font-semibold text-warning-text")}>
                            {formatCurrency(s.outstanding)} outstanding
                          </span>,
                        ]}
                      />
                    </button>
                    <div className="flex shrink-0">{rowActions(p)}</div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
      <PartnerDialog open={dialogOpen} onOpenChange={setDialogOpen} partner={editing} />
      {confirmDialog}
      <PartnerStatementDrawer
        partner={statementPartner}
        open={statementOpen}
        onOpenChange={(o) => { setStatementOpen(o); if (!o) setStatementPartner(null); }}
      />
    </>
  );
}
