import { useState } from "react";
import { SettingsBlock, SettingsRow, SettingsSection } from "./SettingsSection";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Upload, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { ImportWizard } from "@/components/import/ImportWizard";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { useUserRole } from "@/hooks/useUserRole";
import { formatTeamDateTime } from "@/lib/teamDateTime";
import { DeleteAllDataDialog } from "@/components/dialogs/DeleteAllDataDialog";
import { describeError } from "@/lib/describeError";
import { importBatchBadge } from "@/lib/importBatchStatus";

// Only what is real lives here: Import, the list of recent imports, and the Danger Zone. The storage
// meter, "Export All", backups and retention cards were constants and timers that toasted success for
// work that never happened (council round 1, C-F1) and were removed until real code backs them.
export const DataManagementSection = () => {
  const { toast } = useToast();
  const { currentTeam } = useTeam();
  // Deleting everything is the team owner's alone (the backend refuses anyone else), so only the owner is
  // shown the Danger zone: a destructive button that can only fail is not offered.
  const { isOwner } = useUserRole();
  const [showImportWizard, setShowImportWizard] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  // Fetch import history
  const {
    data: importHistory,
    refetch: refetchHistory,
    isError: historyFailed,
    error: historyError,
  } = useQuery({
    queryKey: ['import-history', currentTeam?.id],
    queryFn: async () => {
      if (!currentTeam?.id) return [];
      const { data, error } = await supabase
        .from('import_batches')
        .select('*')
        .eq('team_id', currentTeam.id)
        .order('created_at', { ascending: false })
        .limit(5);
      
      if (error) throw error;
      return data || [];
    },
    enabled: !!currentTeam?.id
  });

  const handleImportComplete = (entityType: string, count: number) => {
    setShowImportWizard(false);
    refetchHistory();
    toast({
      title: "Import complete",
      description: `Successfully imported ${count} ${entityType}.`
    });
  };

  // "Nothing imported" (neutral) when a finished run brought no rows in; the skipped count stays beside it.
  const getStatusBadge = (batch: { status: string | null; imported_count: number | null; skipped_count: number | null }) => {
    const badge = importBatchBadge(batch);
    if (badge.variant === 'destructive') {
      return (
        <Badge variant="outline" className="border-transparent bg-destructive/10 text-destructive-text">
          {badge.label}
        </Badge>
      );
    }
    return <Badge variant={badge.variant}>{badge.label}</Badge>;
  };

  const hasHistory = !historyFailed && !!importHistory && importHistory.length > 0;

  return (
    <div className="space-y-8">
      {/* Import, with the recent imports as its rows */}
      <SettingsSection
        title="Import data"
        description="Bring vehicles, customers or bookings in from another system (CSV or Excel)."
        action={
          <Button
            className="w-full sm:w-auto shrink-0"
            onClick={() => setShowImportWizard(true)}
          >
            <Upload className="w-4 h-4 mr-2" aria-hidden="true" />
            Import data
          </Button>
        }
      >
        {historyFailed ? (
          <SettingsBlock
            role="alert"
            className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-sm text-muted-foreground">
              Couldn't load your recent imports. {describeError(historyError, '')}
            </p>
            <Button variant="outline" size="sm" className="shrink-0 self-start" onClick={() => refetchHistory()}>
              Retry
            </Button>
          </SettingsBlock>
        ) : hasHistory ? (
          <>
            <h3 className="py-2.5 text-xs font-medium text-muted-foreground">Recent imports</h3>
            <ul className="divide-y divide-border">
              {importHistory.map((batch) => (
                <li
                  key={batch.id}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium first-letter:uppercase">
                      {batch.entity_type} import
                    </p>
                    <p className="text-xs text-muted-foreground truncate" title={batch.file_name || undefined}>
                      {batch.file_name || 'Unknown file'}
                    </p>
                    {batch.created_at && (
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {formatTeamDateTime(batch.created_at)}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-xs tabular-nums whitespace-nowrap">
                      <span className="text-foreground">{batch.imported_count ?? 0} imported</span>
                      {(batch.skipped_count ?? 0) > 0 && (
                        <span className="text-muted-foreground ml-2">{batch.skipped_count} skipped</span>
                      )}
                    </div>
                    {getStatusBadge(batch)}
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </SettingsSection>

      {/* Danger zone: the red is on the action, not on a box or a line around it. Owner only. */}
      {isOwner && (
      <SettingsSection title="Danger zone">
        <SettingsRow
          label="Delete all data"
          description="Permanently delete all your data. This requires email verification and cannot be undone."
        >
          <Button
            variant="destructive"
            onClick={() => setShowDeleteDialog(true)}
            className="w-full sm:w-auto shrink-0"
          >
            <Trash2 className="w-4 h-4 mr-2" aria-hidden="true" />
            Delete all data
          </Button>
        </SettingsRow>
      </SettingsSection>
      )}

      {/* Import Wizard Dialog */}
      <Dialog open={showImportWizard} onOpenChange={setShowImportWizard}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Import data</DialogTitle>
          </DialogHeader>
          <ImportWizard 
            onClose={() => setShowImportWizard(false)}
            onComplete={handleImportComplete}
          />
        </DialogContent>
      </Dialog>

      {/* Delete All Data Dialog */}
      {isOwner && (
        <DeleteAllDataDialog
          open={showDeleteDialog}
          onOpenChange={setShowDeleteDialog}
        />
      )}
    </div>
  );
};