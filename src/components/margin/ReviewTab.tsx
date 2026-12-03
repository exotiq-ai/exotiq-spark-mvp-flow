import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sparkles, Check, X, Upload, FileText, AlertCircle, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/marginCsv";
import { ReceiptUploadDialog } from "./ReceiptUploadDialog";
import { isFeatureEnabled } from "@/lib/featureFlags";
import { describeError } from "@/lib/describeError";
import { expenseSourceLabel, formatDay, sentenceCase } from "@/lib/statusLabels";
import { MarginLoadError } from "./MarginLoadError";

type ReviewExpense = {
  id: string;
  vehicle_id: string | null;
  booking_id: string | null;
  expense_type: string;
  amount: number;
  expense_date: string;
  vendor: string | null;
  notes: string | null;
  source_module: string;
  review_reason: string | null;
  auto_routed_reason: string | null;
  requires_admin_approval: boolean | null;
  ai_confidence: number | null;
  ai_parsed_fields: any;
  receipt_url: string | null;
  linked_damage_claim_id: string | null;
};

const TYPES = [
  "fuel","insurance","maintenance","cleaning","storage","registration","detailing",
  "toll","parking","damage","transport","tax","overhead","other",
];

type BookingOption = { id: string; label: string };

export function ReviewTab() {
  const { currentTeam } = useTeam();
  const [rows, setRows] = useState<ReviewExpense[]>([]);
  const [vehicleMap, setVehicleMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  // A failed read is an error with Retry, never "Nothing to review".
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editing, setEditing] = useState<Record<string, Partial<ReviewExpense>>>({});
  const [bookingOptions, setBookingOptions] = useState<Record<string, BookingOption[]>>({});
  // Reject asks in the app's own dialog: Cancel and Escape do nothing (round 10, fable-B R10-1).
  const [rejectTarget, setRejectTarget] = useState<ReviewExpense | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);

  const refresh = useCallback(async () => {
    if (!currentTeam?.id) return;
    setLoading(true);
    setLoadError(null);
    const [{ data: exps, error: expsError }, { data: vehs, error: vehsError }] = await Promise.all([
      supabase
        .from("vehicle_expenses")
        .select("id, vehicle_id, booking_id, expense_type, amount, expense_date, vendor, notes, source_module, review_reason, auto_routed_reason, requires_admin_approval, ai_confidence, ai_parsed_fields, receipt_url, linked_damage_claim_id")
        .eq("team_id", currentTeam.id)
        .eq("status", "pending_review")
        .order("created_at", { ascending: false }),
      supabase.from("vehicles").select("id, make, model").eq("team_id", currentTeam.id),
    ]);
    if (expsError || vehsError) {
      setLoadError(describeError(expsError || vehsError, "Expenses to review could not be loaded. Try again."));
      setLoading(false);
      return;
    }
    setRows((exps || []) as any);
    const map: Record<string, string> = {};
    (vehs || []).forEach((v: any) => (map[v.id] = `${v.make} ${v.model}`));
    setVehicleMap(map);
    setLoading(false);
  }, [currentTeam?.id]);

  useEffect(() => { refresh(); }, [refresh]);

  // Realtime subscription
  useEffect(() => {
    if (!currentTeam?.id) return;
    const ch = supabase
      .channel(`expense-review-${currentTeam.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "vehicle_expenses", filter: `team_id=eq.${currentTeam.id}` }, () => refresh())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [currentTeam?.id, refresh]);

  // Fetch bookings matching vehicle+date for each row, used by the "Assign to rental" picker
  useEffect(() => {
    if (!currentTeam?.id || rows.length === 0) return;
    (async () => {
      const next: Record<string, BookingOption[]> = {};
      for (const r of rows) {
        if (!r.vehicle_id) continue;
        const { data } = await supabase
          .from("bookings")
          .select("id, customer_name, start_date, end_date")
          .eq("team_id", currentTeam.id)
          .eq("vehicle_id", r.vehicle_id)
          .lte("start_date", `${r.expense_date}T23:59:59`)
          .gte("end_date", `${r.expense_date}T00:00:00`)
          .order("start_date", { ascending: false })
          .limit(10);
        next[r.id] = (data || []).map((b: any) => ({
          id: b.id,
          label: `${b.customer_name} · ${new Date(b.start_date).toLocaleDateString()}–${new Date(b.end_date).toLocaleDateString()}`,
        }));
      }
      setBookingOptions(next);
    })();
  }, [currentTeam?.id, rows]);

  const update = (id: string, patch: Partial<ReviewExpense>) =>
    setEditing((e) => ({ ...e, [id]: { ...e[id], ...patch } }));

  const approve = async (row: ReviewExpense) => {
    const p = editing[row.id] || {};
    const bookingId = (p.booking_id === "" ? null : (p.booking_id ?? row.booking_id)) ?? null;
    const { error } = await supabase.rpc("review_expense", {
      p_expense_id: row.id,
      p_action: "approve",
      p_amount: p.amount ?? null,
      p_expense_type: p.expense_type ?? null,
      p_vehicle_id: (p.vehicle_id === "" ? null : p.vehicle_id) ?? null,
      p_booking_id: bookingId,
      p_notes: p.notes ?? null,
    });
    if (error) return toast.error(describeError(error, "Could not approve the expense"));
    toast.success("Expense approved", {
      action: {
        label: "View",
        onClick: () => { window.location.href = `/dashboard/margin?tab=expenses&highlight=${row.id}`; },
      },
    });
    refresh();
  };

  const openReject = (row: ReviewExpense) => {
    setRejectReason("");
    setRejectTarget(row);
  };

  const reject = async () => {
    if (!rejectTarget) return;
    setRejecting(true);
    const { error } = await supabase.rpc("review_expense", {
      p_expense_id: rejectTarget.id,
      p_action: "reject",
      p_notes: rejectReason.trim() || null,
    });
    setRejecting(false);
    if (error) return toast.error(describeError(error, "Could not reject the expense"));
    setRejectTarget(null);
    toast.success("Expense rejected");
    refresh();
  };

  if (loadError) return <MarginLoadError title="Review could not load" message={loadError} onRetry={refresh} />;

  return (
    <>
      <Card variant="flat" className="overflow-hidden">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <CardTitle as="h2" className="text-base">Review queue</CardTitle>
              {rows.length > 0 && <Badge variant="neutral" className="tabular-nums">{rows.length}</Badge>}
            </div>
            <CardDescription className="text-xs">
              Expenses awaiting your confirmation. Nothing here counts toward P&L until approved.
            </CardDescription>
          </div>
          {/* DPA §3.8: receipt OCR routes through AI Gateway → Gemini.
              Re-enable only after migrating to a direct non-Lovable OCR path.
              While the flag is off the header says nothing about it: a line advertising something that
              is not there is noise (the same rule as the hidden Telematics and AI settings tabs). */}
          {isFeatureEnabled('receiptScanning') && (
            <Button size="sm" className="min-h-10 lg:min-h-9 shrink-0" onClick={() => setUploadOpen(true)}>
              <Upload className="h-4 w-4 mr-2" aria-hidden="true" /> Upload receipts
            </Button>
          )}
        </CardHeader>
        {/* One surface: each expense is a flat row on a hairline, not a bordered card inside the card. */}
        <CardContent className="divide-y divide-border/60 border-t border-border/60 p-0">
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">Loading…</div>
          ) : rows.length === 0 ? (
            // The sentence alone, as Expenses and Deposits say theirs (round 5, fable-B R5-6: no centred tick).
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              {isFeatureEnabled('receiptScanning')
                ? "Nothing to review. New AI-parsed receipts, big-ticket maintenance and damage claims will appear here."
                : "Nothing to review. Big-ticket maintenance and damage claims will appear here."}
            </p>
          ) : (
            rows.map((row) => {
              const draft = editing[row.id] || {};
              const amount = draft.amount ?? row.amount;
              const expense_type = draft.expense_type ?? row.expense_type;
              const vehicle_id = draft.vehicle_id ?? row.vehicle_id ?? "";
              const isAI = row.source_module === "ai_receipt";
              const isDamage = row.source_module === "damage";
              return (
                <div key={row.id} className="space-y-3 px-4 py-4 sm:px-6">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="neutral" className="text-xs">
                        {expenseSourceLabel(row.source_module)}
                      </Badge>
                      {isAI && row.ai_confidence != null && (
                        <Badge variant="neutral" className="text-xs flex items-center gap-1">
                          <Sparkles className="h-3 w-3 text-accent-text" aria-hidden="true" />
                          {Math.round(row.ai_confidence * 100)}% confidence
                        </Badge>
                      )}
                      {isDamage && <Badge variant="warning" className="text-xs">Owner must confirm</Badge>}
                      {row.requires_admin_approval && (
                        <Badge variant="warning" className="text-xs flex items-center gap-1">
                          <ShieldAlert className="h-3 w-3" aria-hidden="true" /> Admin approval required
                        </Badge>
                      )}
                      {row.booking_id && (
                        <Badge variant="neutral" className="text-xs">Linked to rental</Badge>
                      )}
                      {row.review_reason && (
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <AlertCircle className="h-3 w-3" aria-hidden="true" />
                          {row.review_reason}
                        </span>
                      )}
                    </div>
                    {row.receipt_url && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="min-h-10 lg:min-h-9"
                        onClick={async () => {
                          const { data } = await supabase.storage
                            .from("expense-receipts")
                            .createSignedUrl(row.receipt_url!, 600);
                          if (data?.signedUrl) window.open(data.signedUrl, "_blank");
                        }}
                      >
                        <FileText className="h-4 w-4 mr-1" aria-hidden="true" /> View receipt
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Amount</Label>
                      <Input
                        type="number"
                        step="0.01"
                        aria-label="Amount"
                        value={amount}
                        onChange={(e) => update(row.id, { amount: Number(e.target.value) })}
                        className="h-10 lg:h-8"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Type</Label>
                      <Select value={expense_type} onValueChange={(v) => update(row.id, { expense_type: v })}>
                        <SelectTrigger className="h-10 lg:h-8" aria-label="Expense type"><SelectValue /></SelectTrigger>
                        <SelectContent className="z-[60]">
                          {TYPES.map((t) => <SelectItem key={t} value={t}>{sentenceCase(t)}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1 col-span-2">
                      <Label className="text-xs">Vehicle</Label>
                      <Select
                        value={vehicle_id || "none"}
                        onValueChange={(v) => update(row.id, { vehicle_id: v === "none" ? "" : v })}
                      >
                        <SelectTrigger className="h-10 lg:h-8" aria-label="Vehicle"><SelectValue placeholder="Overhead" /></SelectTrigger>
                        <SelectContent className="z-[60]">
                          <SelectItem value="none">Overhead</SelectItem>
                          {Object.entries(vehicleMap).map(([id, label]) => (
                            <SelectItem key={id} value={id}>{label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {vehicle_id && (bookingOptions[row.id]?.length ?? 0) > 0 && (
                    <div className="space-y-1">
                      <Label className="text-xs">Assign to rental (optional)</Label>
                      <Select
                        value={(editing[row.id]?.booking_id ?? row.booking_id ?? "none") as string}
                        onValueChange={(v) => update(row.id, { booking_id: v === "none" ? "" : v })}
                      >
                        <SelectTrigger className="h-10 lg:h-8" aria-label="Assign to rental"><SelectValue placeholder="Not linked" /></SelectTrigger>
                        <SelectContent className="z-[60]">
                          <SelectItem value="none">Not linked to a rental</SelectItem>
                          {(bookingOptions[row.id] || []).map((b) => (
                            <SelectItem key={b.id} value={b.id}>{b.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-muted-foreground">
                    <span>
                      <span className="tabular-nums">{formatDay(row.expense_date)}</span> · {row.vendor || "No vendor"}
                      {row.notes && <> · <span className="italic">{row.notes}</span></>}
                    </span>
                    <span className="font-medium text-foreground tabular-nums">{formatCurrency(amount)}</span>
                  </div>

                  <div className="flex gap-2 justify-end">
                    <Button size="sm" variant="ghost" className="min-h-10 lg:min-h-9" onClick={() => openReject(row)}>
                      <X className="h-4 w-4 mr-1" aria-hidden="true" /> Reject
                    </Button>
                    {/* Outline: every row has an Approve, so none of them is the screen's one filled button. */}
                    <Button size="sm" variant="outline" className="min-h-10 lg:min-h-9" onClick={() => approve(row)}>
                      <Check className="h-4 w-4 mr-1" aria-hidden="true" /> Approve
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
      <ReceiptUploadDialog open={uploadOpen} onOpenChange={setUploadOpen} onComplete={refresh} />
      <Dialog open={rejectTarget !== null} onOpenChange={(open) => { if (!open && !rejecting) setRejectTarget(null); }}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Reject this expense?</DialogTitle>
            <DialogDescription>
              It leaves the queue and never counts toward P&L. A rejected expense cannot be approved later.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="reject-expense-reason">Reason (optional)</Label>
            <Textarea
              id="reject-expense-reason"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)} disabled={rejecting}>Cancel</Button>
            <Button variant="destructive" onClick={reject} disabled={rejecting}>Reject expense</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
