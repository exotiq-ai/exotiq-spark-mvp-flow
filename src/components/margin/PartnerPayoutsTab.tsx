import { useEffect, useId, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiRail } from "@/components/common/KpiRail";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Download, Check, ChevronRight, ChevronDown, MoreHorizontal, Ban, RotateCcw, AlertTriangle, RefreshCw } from "lucide-react";
import { toCsv, downloadCsv, formatCurrency } from "@/lib/marginCsv";
import { allowedActions, type PayoutAction } from "@/lib/payoutTransitions";
import { useUserRole } from "@/hooks/useUserRole";
import { toast } from "sonner";
import { describeError } from "@/lib/describeError";
import { useConfirmDialog } from "./useConfirmDialog";
import { useIsDesktop } from "@/hooks/use-mobile";
import { PAYOUT_PAGE_SIZE, defaultPayoutStatusFilter, markPaidOutcome, reconcileNote } from "@/lib/marginSummary";
import { localDay, localDayStartIso } from "@/lib/marginDates";
import { formatDay, formatDayRange, payoutMethodLabel, payoutStatusBadge } from "@/lib/statusLabels";
import { InlineList } from "@/components/common/InlineList";
import { cn } from "@/lib/utils";
import { MarginLoadError } from "./MarginLoadError";

const PAYOUT_METHODS = ["ACH", "Check", "Wire", "Stripe", "Cash", "Other"];

interface Payout {
  id: string;
  booking_id: string;
  partner_id: string;
  vehicle_id: string;
  gross_rental_base: number;
  platform_fee_amount: number;
  net_after_fee: number;
  net_to_partner: number;
  split_type: string;
  split_value_snapshot: number;
  operator_adjustments: number;
  status: string;
  paid_at: string | null;
  created_at: string;
  payout_reference: string | null;
  payout_method: string | null;
  void_reason: string | null;
  voided_at: string | null;
  reconcile_flag?: boolean | null;
  reconcile_note?: string | null;
}

/** Compact control sizes start at lg: a 768 px tablet is a touch device. */
const TOUCH_ICON = "h-10 w-10 lg:h-8 lg:w-8";
const TOUCH_CONTROL = "min-h-10 lg:min-h-9";
/** The desktop table's row menu: pinned to the right edge, so it is in view whatever the names are. */
const ACTIONS_CELL = "sticky right-0 w-10 bg-card px-1";
/** Vehicle and Booking are columns from 2xl; below it they are a muted second line under the partner. */
const WIDE_ONLY = "hidden 2xl:table-cell";
/** Created and Net are columns from xl; below it Created is a line under the partner, Net is in the details. */
const XL_ONLY = "hidden xl:table-cell";

const startOfMonth = () => { const d = new Date(); d.setDate(1); d.setHours(0,0,0,0); return d; };
const startOfYear = () => { const d = new Date(); d.setMonth(0,1); d.setHours(0,0,0,0); return d; };

export function PartnerPayoutsTab() {
  const { currentTeam } = useTeam();
  const { isOwnerOrAdmin } = useUserRole();
  const [rows, setRows] = useState<Payout[]>([]);
  const [partners, setPartners] = useState<Record<string, string>>({});
  const [vehicles, setVehicles] = useState<Record<string, string>>({});
  const [bookings, setBookings] = useState<Record<string, { reference?: string | null; start_date?: string | null; end_date?: string | null }>>({});
  const [loading, setLoading] = useState(true);
  // A failed read is an error with Retry, never "No partner payouts yet".
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [filterPartner, setFilterPartner] = useState<string>("all");
  // Until the operator picks a status, the list opens on what still has to be paid (when there is any).
  const [pickedStatus, setPickedStatus] = useState<string | null>(null);
  const filterStatus = pickedStatus ?? defaultPayoutStatusFilter(rows);
  const [visibleCount, setVisibleCount] = useState(PAYOUT_PAGE_SIZE);
  const isDesktop = useIsDesktop();
  const [bulkOpen, setBulkOpen] = useState(false);
  // A row's own "Mark paid" acts on that row and leaves the ticked rows alone (round 11, opus-B R11-3).
  const [markTarget, setMarkTarget] = useState<string | null>(null);
  // What a failed "Mark N paid" did, shown in the dialog, which stays open so Confirm retries the rest.
  const [markError, setMarkError] = useState<string | null>(null);
  // Set to today's local day each time the dialog opens (round 11, sonnet-B R11-4).
  const [bulkDate, setBulkDate] = useState<string>(() => localDay(new Date()));
  const [bulkRef, setBulkRef] = useState("");
  const [bulkMethod, setBulkMethod] = useState<string>("ACH");
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<Payout | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [busy, setBusy] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const fieldId = useId();

  const refresh = async () => {
    if (!currentTeam?.id) return;
    setLoading(true);
    setLoadError(null);
    const [{ data: ps, error: psError }, { data: prs, error: prsError }, { data: vehs, error: vehsError }] = await Promise.all([
      supabase.from("partner_payouts").select("*").eq("team_id", currentTeam.id).order("created_at", { ascending: false }),
      supabase.from("vehicle_partners").select("id, name").eq("team_id", currentTeam.id),
      supabase.from("vehicles").select("id, make, model, name").eq("team_id", currentTeam.id),
    ]);
    const readError = psError || prsError || vehsError;
    if (readError) {
      setLoadError(describeError(readError, "Partner payouts could not be loaded. Try again."));
      setLoading(false);
      return;
    }
    setRows((ps || []) as any);
    const pm: Record<string, string> = {};
    (prs || []).forEach((p: any) => (pm[p.id] = p.name));
    setPartners(pm);
    const vm: Record<string, string> = {};
    (vehs || []).forEach((v: any) => (vm[v.id] = v.name || `${v.make} ${v.model}`));
    setVehicles(vm);

    const bookingIds = Array.from(new Set((ps || []).map((p: any) => p.booking_id).filter(Boolean)));
    if (bookingIds.length) {
      const { data: bks, error: bksError } = await supabase
        .from("bookings")
        .select("id, booking_ref, start_date, end_date")
        .in("id", bookingIds);
      if (bksError) {
        setLoadError(describeError(bksError, "Partner payouts could not be loaded. Try again."));
        setLoading(false);
        return;
      }
      const bm: typeof bookings = {};
      (bks || []).forEach((b: any) => (bm[b.id] = { reference: b.booking_ref, start_date: b.start_date, end_date: b.end_date }));
      setBookings(bm);
    }
    setLoading(false);
  };

  useEffect(() => { refresh();   }, [currentTeam?.id]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filterPartner !== "all" && r.partner_id !== filterPartner) return false;
      if (filterStatus !== "all" && r.status !== filterStatus) return false;
      return true;
    });
  }, [rows, filterPartner, filterStatus]);

  // A year of payouts is one row each; mount a page at a time.
  useEffect(() => { setVisibleCount(PAYOUT_PAGE_SIZE); }, [filterPartner, filterStatus]);
  const visible = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);
  const remaining = filtered.length - visible.length;

  // Money action: "Mark N paid" acts only on ticked rows the operator can see. A filter change (or a smaller
  // page) drops hidden rows from the selection, so N is always the ticked rows in view (round 10, fable-B R10-4).
  const visibleIds = useMemo(() => new Set(visible.map((r) => r.id)), [visible]);
  useEffect(() => {
    setSelected((prev) => {
      const kept = Array.from(prev).filter((id) => visibleIds.has(id));
      return kept.length === prev.size ? prev : new Set(kept);
    });
  }, [visibleIds]);
  const selectedIds = Array.from(selected).filter((id) => visibleIds.has(id));

  const summary = useMemo(() => {
    const som = startOfMonth().getTime();
    const soy = startOfYear().getTime();
    let pending = 0, paidMTD = 0, paidYTD = 0;
    rows.forEach((r) => {
      const amt = Number(r.net_to_partner) || 0;
      if (r.status === "pending" || r.status === "scheduled") pending += amt;
      if (r.status === "paid" && r.paid_at) {
        const t = new Date(r.paid_at).getTime();
        if (t >= soy) paidYTD += amt;
        if (t >= som) paidMTD += amt;
      }
    });
    return { pending, paidMTD, paidYTD };
  }, [rows]);

  const toggleSelect = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const togglePending = () => {
    const pendingIds = visible.filter((r) => r.status === "pending").map((r) => r.id);
    const allSelected = pendingIds.every((id) => selected.has(id));
    const next = new Set(selected);
    pendingIds.forEach((id) => allSelected ? next.delete(id) : next.add(id));
    setSelected(next);
  };

  const toggleExpand = (id: string) => {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpanded(next);
  };

  const transition = async (
    payoutId: string,
    action: PayoutAction,
    extra: { paidAt?: string; reference?: string; method?: string; reason?: string } = {}
  ) => {
    const { error } = await supabase.rpc("fn_transition_payout", {
      p_payout_id: payoutId,
      p_action: action,
      p_paid_at: extra.paidAt || null,
      p_reference: extra.reference || null,
      p_method: extra.method || null,
      p_reason: extra.reason || null,
    });
    if (error) throw error;
  };

  const openMarkPaid = (target: string | null) => {
    setMarkTarget(target);
    setMarkError(null);
    setBulkDate(localDay(new Date()));
    setBulkOpen(true);
  };
  const closeMarkPaid = () => {
    setBulkOpen(false);
    setMarkTarget(null);
    setMarkError(null);
  };

  // Money path: each payout is marked by its own call, and only a call that succeeded counts as paid. After any
  // failure the list is read again, only the payouts that were not marked stay ticked, the dialog says exactly
  // what happened and stays open, so Confirm retries the rest (round 11, opus-B R11-1).
  const markPaid = async (ids: string[], day: string, reference: string, method: string) => {
    setBusy(true);
    setMarkError(null);
    const paid = new Set<string>();
    let firstError: unknown = null;
    for (const id of ids) {
      try {
        await transition(id, "mark_paid", { paidAt: localDayStartIso(day), reference, method });
        paid.add(id);
      } catch (e: unknown) {
        if (firstError === null) firstError = e;
      }
    }
    setSelected((prev) => new Set(Array.from(prev).filter((id) => !paid.has(id))));
    setBusy(false);
    if (firstError === null) {
      toast.success(`${ids.length} payout${ids.length === 1 ? "" : "s"} marked paid`);
      closeMarkPaid();
      setBulkRef("");
    } else {
      setMarkError(markPaidOutcome(paid.size, ids.length, describeError(firstError, "Could not mark the payout paid.")));
    }
    refresh();
  };

  const confirmVoid = async () => {
    if (!voidTarget) return;
    setBusy(true);
    try {
      await transition(voidTarget.id, "void", { reason: voidReason });
      toast.success("Payout voided");
      setVoidOpen(false);
      setVoidTarget(null);
      setVoidReason("");
      refresh();
    } catch (e: unknown) {
      toast.error(describeError(e, "Could not void the payout"));
    } finally {
      setBusy(false);
    }
  };

  const reopen = async (payout: Payout) => {
    const ok = await confirm({
      title: "Re-open this voided payout?",
      description: "It returns to pending and clears the void details.",
      confirmLabel: "Re-open payout",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await transition(payout.id, "reopen");
      toast.success("Payout re-opened");
      refresh();
    } catch (e: unknown) {
      toast.error(describeError(e, "Could not re-open the payout"));
    } finally {
      setBusy(false);
    }
  };

  const recompute = async (payout: Payout) => {
    const ok = await confirm({
      title: "Recompute this payout from the current booking?",
      description: "Only pending payouts can be refreshed.",
      confirmLabel: "Recompute payout",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await transition(payout.id, "recompute" as any);
      toast.success("Payout recomputed from booking");
      refresh();
    } catch (e: unknown) {
      toast.error(describeError(e, "Could not recompute the payout"));
    } finally {
      setBusy(false);
    }
  };

  const openVoid = (payout: Payout) => {
    setVoidTarget(payout);
    setVoidReason("");
    setVoidOpen(true);
  };


  const handleExport = () => {
    const csv = toCsv(
      filtered.map((r) => ({
        ...r,
        partner: partners[r.partner_id] || r.partner_id,
        vehicle: vehicles[r.vehicle_id] || r.vehicle_id,
        booking_ref: bookings[r.booking_id]?.reference || r.booking_id,
      })) as any,
      [
        { key: "created_at", label: "Created" },
        { key: "partner", label: "Partner" },
        { key: "vehicle", label: "Vehicle" },
        { key: "booking_ref", label: "Booking" },
        { key: "gross_rental_base", label: "Gross Base" },
        { key: "platform_fee_amount", label: "Platform Fee" },
        { key: "net_after_fee", label: "Net After Fee" },
        { key: "split_type", label: "Split Type" },
        { key: "split_value_snapshot", label: "Split Value" },
        { key: "net_to_partner", label: "Net to Partner" },
        { key: "status", label: "Status" },
        { key: "paid_at", label: "Paid At" },
        { key: "payout_reference", label: "Reference" },
      ]
    );
    downloadCsv(`partner-payouts-${Date.now()}.csv`, csv);
  };

  const selectedCount = selectedIds.length;
  const markIds = markTarget ? [markTarget] : selectedIds;
  const markCount = markIds.length;
  const pendingInView = visible.filter((r) => r.status === "pending");
  const allPendingSelected = pendingInView.length > 0 && pendingInView.every((r) => selected.has(r.id));
  const bookingRef = (r: Payout) => bookings[r.booking_id]?.reference || r.booking_id.slice(0, 8);

  // The pieces of a payout row, shared by the desktop table and the stacked rows below lg.
  const selectBox = (r: Payout) =>
    r.status === "pending" ? (
      // A 40 px label around the 16 px box: the box alone is too small to hit with a thumb.
      <label className={`grid cursor-pointer place-items-center rounded-md hover:bg-muted/60 ${TOUCH_ICON}`}>
        <Checkbox
          checked={selected.has(r.id)}
          onCheckedChange={() => toggleSelect(r.id)}
          aria-label={`Select payout for ${partners[r.partner_id] || "partner"}, ${vehicles[r.vehicle_id] || "vehicle"}, booking ${bookingRef(r)}`}
        />
      </label>
    ) : null;

  const detailToggle = (r: Payout, isOpen: boolean) => (
    <button
      type="button"
      onClick={() => toggleExpand(r.id)}
      aria-expanded={isOpen}
      aria-label={`${isOpen ? "Hide" : "Show"} payout details for booking ${bookingRef(r)}`}
      className={`grid place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${TOUCH_ICON}`}
    >
      {isOpen ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
    </button>
  );

  // A warning on a money row is a visible word, not a hover-only icon; the reason is in the row's details
  // (round 5, opus-B R5-7).
  const checkFlag = (r: Payout) =>
    r.reconcile_flag ? (
      <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-warning-text">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        Check amount
      </span>
    ) : null;

  const statusCell = (r: Payout, withFlag = true) => {
    const badge = payoutStatusBadge(r.status);
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge variant={badge.variant} className="whitespace-nowrap">{badge.label}</Badge>
        {withFlag && checkFlag(r)}
      </div>
    );
  };

  const rowActions = (r: Payout) => (
    <RowActions
      payout={r}
      label={`Actions for payout to ${partners[r.partner_id] || "partner"}, booking ${bookingRef(r)}`}
      isOwnerOrAdmin={isOwnerOrAdmin}
      busy={busy}
      onMarkPaid={() => openMarkPaid(r.id)}
      onVoid={() => openVoid(r)}
      onReopen={() => reopen(r)}
      onRecompute={() => recompute(r)}
    />
  );

  const payoutDetail = (r: Payout) => {
    const bk = bookings[r.booking_id];
    return (
      <>
      {r.reconcile_flag && (
        <p className="mb-3 flex items-start gap-1.5 text-sm text-warning-text">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{reconcileNote(r.reconcile_note)}</span>
        </p>
      )}
      <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
        <Stat label="Gross base" value={formatCurrency(r.gross_rental_base)} />
        <Stat label="Platform fee" value={formatCurrency(r.platform_fee_amount)} />
        <Stat label="Net after fee" value={formatCurrency(r.net_after_fee)} />
        <Stat label="Adjustments" value={formatCurrency(r.operator_adjustments)} />
        <Stat label="Split" value={r.split_type === "percentage" ? `${r.split_value_snapshot}% to partner` : `${formatCurrency(r.split_value_snapshot)}/day`} />
        <Stat label="To partner" value={formatCurrency(r.net_to_partner)} highlight />
        <Stat label="Method" value={payoutMethodLabel(r.payout_method)} />
        <Stat label="Reference" value={r.payout_reference || "—"} />
        {r.paid_at && <Stat label="Paid" value={formatDay(r.paid_at)} />}
        {r.status === "voided" && r.void_reason && <Stat label="Void reason" value={r.void_reason} />}
        {bk?.start_date && <Stat label="Booking dates" value={formatDayRange(bk.start_date, bk.end_date)} />}
      </dl>
      </>
    );
  };
  const partnerOptions = Object.entries(partners).sort((a, b) => a[1].localeCompare(b[1]));

  if (loadError) {
    return <MarginLoadError title="Partner payouts could not load" message={loadError} onRetry={refresh} />;
  }

  return (
    <div className="space-y-4">
      {/* Owed and paid: one rail. What is still owed is amber only while there is something owed. */}
      <KpiRail
        label="Partner payout totals"
        className="border-b border-border/60 pb-4"
        items={[
          {
            key: "pending",
            label: "Pending obligations",
            value: formatCurrency(summary.pending),
            hint: "all-time",
            tone: summary.pending > 0 ? "warning" : "default",
          },
          { key: "paid-mtd", label: "Paid this month", value: formatCurrency(summary.paidMTD) },
          { key: "paid-ytd", label: "Paid this year", value: formatCurrency(summary.paidYTD) },
        ]}
      />


      <Card variant="flat" className="overflow-hidden">
        <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-baseline gap-2">
            <CardTitle as="h2" className="text-base">Partner payouts</CardTitle>
            {!loading && filtered.length > 0 && (
              <span className="text-sm text-muted-foreground tabular-nums">
                {visible.length === filtered.length ? filtered.length : `${visible.length} of ${filtered.length}`}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={filterPartner} onValueChange={setFilterPartner}>
              <SelectTrigger className="h-10 w-full sm:w-[180px] lg:h-9" aria-label="Filter by partner"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All partners</SelectItem>
                {partnerOptions.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterStatus} onValueChange={setPickedStatus}>
              <SelectTrigger className="h-10 min-w-0 flex-1 sm:w-[150px] sm:flex-none lg:h-9" aria-label="Filter by payout status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="scheduled">Scheduled</SelectItem>
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="voided">Voided</SelectItem>
              </SelectContent>
            </Select>
            {selectedCount > 0 && (
              <Button size="sm" className={TOUCH_CONTROL} onClick={() => openMarkPaid(null)}>
                <Check className="h-4 w-4 mr-2" aria-hidden="true" /> Mark {selectedCount} paid
              </Button>
            )}
            <Button size="sm" variant="outline" className={TOUCH_CONTROL} onClick={handleExport} disabled={!filtered.length}>
              <Download className="h-4 w-4 mr-2" aria-hidden="true" /> CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {/* Loading and empty states sit outside the table: inside it they were as wide as the table and
              started off-screen on a phone. */}
          {loading ? (
            <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">Loading…</p>
          ) : filtered.length === 0 ? (
            <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">
              {rows.length === 0 ? "No partner payouts yet." : "No partner payouts match these filters."}
            </p>
          ) : isDesktop ? (
            // The table never needs to scroll beside the sidebar (round 10, fable-B R10-3): below 2xl Vehicle and
            // Booking are a muted line under the partner, below xl Created is a line there too and Net is in the
            // row's details; the partner takes the width that is left and wraps, never widening the table; the
            // row menu is pinned to the right edge. Page widths 720 / 976 / 1062 / 1136 all fit the card.
            <div className="overflow-x-auto border-t border-border/60" data-testid="payouts-table">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10 px-1">
                      {pendingInView.length > 0 && (
                        <label className={`grid cursor-pointer place-items-center rounded-md hover:bg-muted/60 ${TOUCH_ICON}`}>
                          <Checkbox
                            checked={allPendingSelected}
                            onCheckedChange={togglePending}
                            aria-label="Select all pending payouts"
                          />
                        </label>
                      )}
                    </TableHead>
                    <TableHead className="w-10 px-1"><span className="sr-only">Details</span></TableHead>
                    <TableHead className={cn(XL_ONLY, "whitespace-nowrap")}>Created</TableHead>
                    <TableHead className="whitespace-nowrap">Partner</TableHead>
                    <TableHead className={cn(WIDE_ONLY, "whitespace-nowrap")}>Vehicle</TableHead>
                    <TableHead className={cn(WIDE_ONLY, "whitespace-nowrap")}>Booking</TableHead>
                    <TableHead className={cn(XL_ONLY, "whitespace-nowrap text-right")}>Net</TableHead>
                    <TableHead className="whitespace-nowrap text-right">To partner</TableHead>
                    <TableHead className="w-px whitespace-nowrap">Status</TableHead>
                    <TableHead className={ACTIONS_CELL}><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.flatMap((r) => {
                    const isOpen = expanded.has(r.id);
                    const nodes = [
                      <TableRow key={`${r.id}-row`} className="group">
                        <TableCell className="px-1">{selectBox(r)}</TableCell>
                        <TableCell className="px-1">{detailToggle(r, isOpen)}</TableCell>
                        <TableCell className={cn(XL_ONLY, "whitespace-nowrap text-sm tabular-nums")}>{formatDay(r.created_at)}</TableCell>
                        {/* The partner takes the width the other columns leave (w-full, with max-w-0 so its text
                            never widens the table) and wraps between words. */}
                        <TableCell className="w-full min-w-[10rem] max-w-0 break-words">
                          {partners[r.partner_id] || "—"}
                          <InlineList
                            className="mt-0.5 text-xs text-muted-foreground 2xl:hidden"
                            items={[vehicles[r.vehicle_id] || "—", <span className="whitespace-nowrap font-mono">{bookingRef(r)}</span>]}
                          />
                          <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums xl:hidden">Created {formatDay(r.created_at)}</span>
                        </TableCell>
                        <TableCell className={cn(WIDE_ONLY, "whitespace-nowrap text-sm")}>{vehicles[r.vehicle_id] || "—"}</TableCell>
                        <TableCell className={cn(WIDE_ONLY, "whitespace-nowrap font-mono text-sm")}>{bookingRef(r)}</TableCell>
                        <TableCell className={cn(XL_ONLY, "text-right tabular-nums")}>{formatCurrency(r.net_after_fee)}</TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">{formatCurrency(r.net_to_partner)}</TableCell>
                        <TableCell>{statusCell(r)}</TableCell>
                        <TableCell className={cn(ACTIONS_CELL, "group-hover:bg-[linear-gradient(hsl(var(--muted)/0.5),hsl(var(--muted)/0.5))]")}>
                          {rowActions(r)}
                        </TableCell>
                      </TableRow>,
                    ];
                    if (isOpen) {
                      nodes.push(
                        <TableRow key={`${r.id}-detail`} className="bg-muted/30 hover:bg-muted/30">
                          <TableCell colSpan={10} className="p-4">{payoutDetail(r)}</TableCell>
                        </TableRow>,
                      );
                    }
                    return nodes;
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            // Phone and tablet: one stacked row per payout. Who, which car and booking on the left; the
            // amount owed and its status on the right; details and actions underneath. Nothing scrolls sideways.
            <div className="border-t border-border/60">
              {pendingInView.length > 0 && (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-border/60 px-4 text-sm">
                  <Checkbox
                    checked={allPendingSelected}
                    onCheckedChange={togglePending}
                    aria-label="Select all pending payouts"
                  />
                  <span aria-hidden="true">
                    Select all pending <span className="tabular-nums text-muted-foreground">({pendingInView.length})</span>
                  </span>
                </label>
              )}
              <ul className="divide-y divide-border/60">
                {visible.map((r) => {
                  const isOpen = expanded.has(r.id);
                  return (
                    <li key={r.id} className="px-4 py-3">
                      <div className="flex items-start gap-2">
                        {r.status === "pending" && <div className="-ml-2 -mt-2 shrink-0">{selectBox(r)}</div>}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium break-words">{partners[r.partner_id] || "—"}</p>
                          <InlineList
                            className="mt-0.5 text-xs text-muted-foreground"
                            items={[vehicles[r.vehicle_id] || "—", <span className="font-mono">{bookingRef(r)}</span>]}
                          />
                          <p className="text-xs text-muted-foreground tabular-nums">Created {formatDay(r.created_at)}</p>
                          {/* "Check amount" gets its own line under the row's facts: beside the badge it widened
                              the right column and squeezed the partner and car names into ~70 px on a phone
                              (round 6, R6-1). */}
                          {r.reconcile_flag && (
                            <p className="mt-1" data-testid="payout-check-flag">{checkFlag(r)}</p>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1" data-testid="payout-amount-column">
                          <span className="text-sm font-semibold tabular-nums">{formatCurrency(r.net_to_partner)}</span>
                          {statusCell(r, false)}
                        </div>
                      </div>
                      <div className="-mb-1 -ml-2 mt-1 flex items-center justify-between gap-2">
                        {/* The word is part of the button: tapping "Details" opens the row, not only the chevron. */}
                        <button
                          type="button"
                          onClick={() => toggleExpand(r.id)}
                          aria-expanded={isOpen}
                          aria-label={`${isOpen ? "Hide" : "Show"} payout details for booking ${bookingRef(r)}`}
                          className="inline-flex h-10 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {isOpen ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
                          <span aria-hidden="true">{isOpen ? "Hide details" : "Details"}</span>
                        </button>
                        {rowActions(r)}
                      </div>
                      {isOpen && <div className="mt-2 rounded-md bg-muted/30 p-3">{payoutDetail(r)}</div>}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {!loading && remaining > 0 && (
            <div className="flex justify-center border-t border-border/60 py-3">
              <Button
                variant="outline"
                className="min-h-10"
                onClick={() => setVisibleCount((n) => n + PAYOUT_PAGE_SIZE)}
              >
                Show {Math.min(PAYOUT_PAGE_SIZE, remaining)} more
                <span className="ml-1 font-normal text-muted-foreground tabular-nums">({remaining} left)</span>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={bulkOpen} onOpenChange={(open) => { if (!open && !busy) closeMarkPaid(); }}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Mark {markCount} payout{markCount === 1 ? "" : "s"} as paid</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-2">
              <Label htmlFor={`${fieldId}-date`}>Payout date</Label>
              <Input id={`${fieldId}-date`} type="date" value={bulkDate} onChange={(e) => setBulkDate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label id={`${fieldId}-method`}>Method</Label>
              <Select value={bulkMethod} onValueChange={setBulkMethod}>
                <SelectTrigger className="h-10 lg:h-9" aria-labelledby={`${fieldId}-method`}><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PAYOUT_METHODS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${fieldId}-ref`}>Reference (optional)</Label>
              <Input id={`${fieldId}-ref`} value={bulkRef} onChange={(e) => setBulkRef(e.target.value)} placeholder="ACH batch #, check #, …" />
            </div>
            {markError && <p role="alert" className="text-sm text-destructive-text">{markError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeMarkPaid} disabled={busy}>Cancel</Button>
            <Button onClick={() => markPaid(markIds, bulkDate, bulkRef, bulkMethod)} disabled={busy || markCount === 0 || !bulkDate}>Confirm</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={voidOpen} onOpenChange={setVoidOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Void payout</DialogTitle>
            <DialogDescription>
              This removes the obligation from your margin. A reason is required for the audit trail.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor={`${fieldId}-void-reason`}>Reason</Label>
            <Textarea
              id={`${fieldId}-void-reason`}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="e.g. Booking cancelled, duplicate, settled off-platform…"
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVoidOpen(false)} disabled={busy}>Cancel</Button>
            <Button variant="destructive" onClick={confirmVoid} disabled={busy || !voidReason.trim()}>Void payout</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}

function RowActions({
  payout,
  label,
  isOwnerOrAdmin,
  busy,
  onMarkPaid,
  onVoid,
  onReopen,
  onRecompute,
}: {
  payout: Payout;
  /** Names the menu button with the payout it belongs to. */
  label: string;
  isOwnerOrAdmin: boolean;
  busy: boolean;
  onMarkPaid: () => void;
  onVoid: () => void;
  onReopen: () => void;
  onRecompute: () => void;
}) {
  const actions = allowedActions(payout.status).filter((a) => a !== "reopen" || isOwnerOrAdmin);
  const canRecompute = payout.status === "pending" || payout.status === "scheduled";
  if (actions.length === 0 && !canRecompute) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className={TOUCH_ICON} disabled={busy} aria-label={label}>
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.includes("mark_paid") && (
          <DropdownMenuItem onClick={onMarkPaid}><Check className="h-4 w-4 mr-2" aria-hidden="true" /> Mark paid</DropdownMenuItem>
        )}
        {canRecompute && (
          <DropdownMenuItem onClick={onRecompute}><RefreshCw className="h-4 w-4 mr-2" /> Recompute from booking</DropdownMenuItem>
        )}
        {actions.includes("void") && (
          <DropdownMenuItem onClick={onVoid} className="text-destructive-text focus:text-destructive-text">
            <Ban className="h-4 w-4 mr-2" /> Void
          </DropdownMenuItem>
        )}
        {actions.includes("reopen") && (
          <DropdownMenuItem onClick={onReopen}><RotateCcw className="h-4 w-4 mr-2" /> Re-open</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Stat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`m-0 tabular-nums [overflow-wrap:anywhere] ${highlight ? "font-semibold" : "font-medium"}`}>{value}</dd>
    </div>
  );
}
