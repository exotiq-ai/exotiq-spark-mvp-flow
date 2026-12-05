import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Plus, Pause, Play, Pencil, Trash2, Repeat } from "lucide-react";
import { formatCurrency } from "@/lib/marginCsv";
import { RecurringTemplateDialog } from "./RecurringTemplateDialog";
import { toast } from "sonner";
import { describeError } from "@/lib/describeError";
import { useConfirmDialog } from "./useConfirmDialog";
import { useIsDesktop } from "@/hooks/use-mobile";
import { formatDay, sentenceCase } from "@/lib/statusLabels";
import { MarginLoadError } from "./MarginLoadError";

type Template = {
  id: string;
  name: string;
  expense_type: string;
  amount: number;
  vendor: string | null;
  notes: string | null;
  cadence: "monthly" | "quarterly" | "annual";
  day_of_month: number;
  next_run_at: string;
  last_run_at: string | null;
  vehicle_id: string | null;
  is_active: boolean;
};

export function RecurringTemplatesTab() {
  const { currentTeam } = useTeam();
  const [rows, setRows] = useState<Template[]>([]);
  const [vehicleMap, setVehicleMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  // A failed read is an error with a retry, never "No recurring templates yet", which invites a duplicate.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Template | null>(null);

  const refresh = useCallback(async () => {
    if (!currentTeam?.id) return;
    setLoading(true);
    const [{ data: tpls, error: tplError }, { data: vehs, error: vehError }] = await Promise.all([
      supabase
        .from("recurring_expense_templates")
        .select("*")
        .eq("team_id", currentTeam.id)
        .order("created_at", { ascending: false }),
      supabase.from("vehicles").select("id, make, model").eq("team_id", currentTeam.id),
    ]);
    const failure = tplError ?? vehError;
    if (failure) {
      setLoadError(describeError(failure, "The recurring templates could not be read."));
      setRows([]);
      setLoading(false);
      return;
    }
    setLoadError(null);
    setRows((tpls ?? []) as Template[]);
    const m: Record<string, string> = {};
    (vehs || []).forEach((v: any) => (m[v.id] = `${v.make} ${v.model}`));
    setVehicleMap(m);
    setLoading(false);
  }, [currentTeam?.id]);

  useEffect(() => { refresh(); }, [refresh]);

  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const isDesktop = useIsDesktop();

  const togglePause = async (t: Template) => {
    const { error } = await supabase
      .from("recurring_expense_templates")
      .update({ is_active: !t.is_active })
      .eq("id", t.id);
    if (error) return toast.error(describeError(error, "Could not update the template"));
    toast.success(t.is_active ? "Paused" : "Resumed");
    refresh();
  };

  const remove = async (t: Template) => {
    const ok = await confirm({
      title: `Delete "${t.name}"?`,
      description: "This won't remove past expenses, only stop future ones.",
      confirmLabel: "Delete template",
      destructive: true,
    });
    if (!ok) return;
    const { error } = await supabase.from("recurring_expense_templates").delete().eq("id", t.id);
    if (error) return toast.error(describeError(error, "Could not delete the template"));
    toast.success("Deleted");
    refresh();
  };

  const statusBadge = (t: Template) => (
    <Badge variant={t.is_active ? "success" : "neutral"}>{t.is_active ? "Active" : "Paused"}</Badge>
  );
  const vehicleLabel = (t: Template) => (t.vehicle_id ? vehicleMap[t.vehicle_id] || "—" : "Overhead");
  const rowActions = (t: Template) => (
    <div className="flex justify-end gap-1">
      <Button size="icon" variant="ghost" className="h-10 w-10 lg:h-8 lg:w-8" onClick={() => togglePause(t)} title={t.is_active ? "Pause" : "Resume"} aria-label={`${t.is_active ? "Pause" : "Resume"} ${t.name}`}>
        {t.is_active ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
      </Button>
      <Button size="icon" variant="ghost" className="h-10 w-10 lg:h-8 lg:w-8" onClick={() => { setEditing(t); setOpen(true); }} title="Edit" aria-label={`Edit ${t.name}`}>
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
      <Button size="icon" variant="ghost" className="h-10 w-10 lg:h-8 lg:w-8" onClick={() => remove(t)} title="Delete" aria-label={`Delete ${t.name}`}>
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
    </div>
  );

  return (
    <Card variant="flat" className="overflow-hidden">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle as="h2" className="text-base flex items-center gap-2">
            <Repeat className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> Recurring expenses
          </CardTitle>
          <CardDescription className="text-xs">
            Templates that create a pending expense on schedule (insurance, garage, subscriptions). You always confirm before they count toward P&amp;L.
          </CardDescription>
        </div>
        <Button size="sm" className="min-h-10 shrink-0 lg:min-h-9" onClick={() => { setEditing(null); setOpen(true); }}>
          <Plus className="h-4 w-4 mr-2" aria-hidden="true" /> New template
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        {/* Loading and empty states sit outside the table, so they centre in the visible card. */}
        {loading ? (
          <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">Loading…</p>
        ) : loadError ? (
          <div className="border-t border-border/60 px-4 pt-4">
            <MarginLoadError surface="card" title="Recurring expenses could not load" message={loadError} onRetry={refresh} />
          </div>
        ) : rows.length === 0 ? (
          <p className="border-t border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">
            No recurring templates yet. Create one for insurance, storage or subscriptions.
          </p>
        ) : isDesktop ? (
          <div className="overflow-x-auto border-t border-border/60">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Cadence</TableHead>
                  <TableHead>Next run</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="font-medium">{t.name}</TableCell>
                    <TableCell>{sentenceCase(t.expense_type)}</TableCell>
                    <TableCell className={t.vehicle_id ? "" : "text-muted-foreground"}>{vehicleLabel(t)}</TableCell>
                    <TableCell>{sentenceCase(t.cadence)}</TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">{formatDay(t.next_run_at)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatCurrency(t.amount)}</TableCell>
                    <TableCell>{statusBadge(t)}</TableCell>
                    <TableCell className="text-right">{rowActions(t)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          // Phone and tablet: one stacked row per template, with the amount, status and actions in view.
          <ul className="divide-y divide-border/60 border-t border-border/60">
            {rows.map((t) => (
              <li key={t.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium [overflow-wrap:anywhere]">{t.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {sentenceCase(t.expense_type)} · {vehicleLabel(t)}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {sentenceCase(t.cadence)} · next {formatDay(t.next_run_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-sm font-semibold tabular-nums">{formatCurrency(t.amount)}</span>
                    {statusBadge(t)}
                  </div>
                </div>
                <div className="-mb-1 -mr-2 mt-1">{rowActions(t)}</div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <RecurringTemplateDialog open={open} onOpenChange={setOpen} onSaved={refresh} initial={editing as any} />
      {confirmDialog}
    </Card>
  );
}
