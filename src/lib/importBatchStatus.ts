// Settings → Data, "Recent imports": the badge says what the import did. A run that finished but brought
// nothing in (every row skipped) is not a green "Completed": the data did not arrive.

export type ImportBadgeVariant = 'success' | 'neutral' | 'destructive';

export function importBatchBadge(batch: {
  status: string | null;
  imported_count: number | null;
  skipped_count?: number | null;
}): { label: string; variant: ImportBadgeVariant } {
  switch (batch.status) {
    case 'completed':
      return (batch.imported_count ?? 0) > 0
        ? { label: 'Completed', variant: 'success' }
        : { label: 'Nothing imported', variant: 'neutral' };
    case 'failed':
      return { label: 'Failed', variant: 'destructive' };
    case 'processing':
      return { label: 'Processing', variant: 'neutral' };
    default:
      return { label: 'Pending', variant: 'neutral' };
  }
}
