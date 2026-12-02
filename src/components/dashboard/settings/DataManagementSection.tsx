import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Upload, Trash2, AlertTriangle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { ImportWizard } from "@/components/import/ImportWizard";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTeam } from "@/contexts/TeamContext";
import { format } from "date-fns";
import { DeleteAllDataDialog } from "@/components/dialogs/DeleteAllDataDialog";
import { describeError } from "@/lib/describeError";

// Only what is real lives here: Import, the list of recent imports, and the Danger Zone. The storage
// meter, "Export All", backups and retention cards were constants and timers that toasted success for
// work that never happened (council round 1, C-F1) and were removed until real code backs them.
export const DataManagementSection = () => {
  const { toast } = useToast();
  const { currentTeam } = useTeam();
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
      title: "Import Complete",
      description: `Successfully imported ${count} ${entityType}.`
    });
  };

  const getStatusBadge = (status: string | null) => {
    switch (status) {
      case 'completed':
        return <Badge className="bg-success/10 text-success hover:bg-success/10">Completed</Badge>;
      case 'failed':
        return <Badge variant="destructive">Failed</Badge>;
      case 'processing':
        return <Badge variant="outline">Processing</Badge>;
      default:
        return <Badge variant="outline">Pending</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Import */}
      <Card className="card-premium p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold">Import data</h3>
            <p className="text-sm text-muted-foreground">
              Bring vehicles, customers or bookings in from another system (CSV or Excel).
            </p>
          </div>
          <Button
            className="w-full sm:w-auto shrink-0"
            onClick={() => setShowImportWizard(true)}
          >
            <Upload className="w-4 h-4 mr-2" aria-hidden="true" />
            Import Data
          </Button>
        </div>

        {/* Import History */}
        {historyFailed && (
          <div
            role="alert"
            className="mt-6 pt-6 border-t flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-sm text-muted-foreground">
              Couldn't load your recent imports. {describeError(historyError, '')}
            </p>
            <Button variant="outline" size="sm" className="shrink-0 self-start" onClick={() => refetchHistory()}>
              Retry
            </Button>
          </div>
        )}
        {!historyFailed && importHistory && importHistory.length > 0 && (
          <div className="mt-6 pt-6 border-t">
            <h4 className="text-sm font-medium text-muted-foreground mb-3">Recent imports</h4>
            <ul className="divide-y divide-border/60">
              {importHistory.map((batch) => (
                <li
                  key={batch.id}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium capitalize">
                      {batch.entity_type} import
                    </p>
                    <p className="text-xs text-muted-foreground truncate" title={batch.file_name || undefined}>
                      {batch.file_name || 'Unknown file'}
                    </p>
                    {batch.created_at && (
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {format(new Date(batch.created_at), 'MMM d, yyyy h:mm a')}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-xs tabular-nums whitespace-nowrap">
                      <span className="text-success">{batch.imported_count ?? 0} imported</span>
                      {(batch.skipped_count ?? 0) > 0 && (
                        <span className="text-muted-foreground ml-2">{batch.skipped_count} skipped</span>
                      )}
                    </div>
                    {getStatusBadge(batch.status)}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      {/* Danger Zone */}
      <Card className="border-destructive/50 p-6">
        <div className="flex items-center space-x-3 mb-6">
          <AlertTriangle className="w-5 h-5 text-destructive" aria-hidden="true" />
          <h3 className="text-lg font-semibold text-destructive">Danger Zone</h3>
        </div>

        <div className="p-4 rounded-lg bg-destructive/5 border border-destructive/20">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h4 className="font-medium">Delete All Data</h4>
              <p className="text-sm text-muted-foreground">
                Permanently delete all your data. This requires email verification and cannot be undone.
              </p>
            </div>
            <Button 
              variant="destructive" 
              onClick={() => setShowDeleteDialog(true)}
              className="w-full sm:w-auto shrink-0"
            >
              <Trash2 className="w-4 h-4 mr-2" aria-hidden="true" />
              Delete All Data
            </Button>
          </div>
        </div>
      </Card>

      {/* Import Wizard Dialog */}
      <Dialog open={showImportWizard} onOpenChange={setShowImportWizard}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Import Data</DialogTitle>
          </DialogHeader>
          <ImportWizard 
            onClose={() => setShowImportWizard(false)}
            onComplete={handleImportComplete}
          />
        </DialogContent>
      </Dialog>

      {/* Delete All Data Dialog */}
      <DeleteAllDataDialog 
        open={showDeleteDialog} 
        onOpenChange={setShowDeleteDialog} 
      />
    </div>
  );
};