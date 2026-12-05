// Moving several cars to Trash at once goes through the same single-car Trash call as the card menu
// (30 days in Trash, owner only, refused server-side while the car has bookings that block it).
// Each car is tried on its own, so one refusal never hides the others, and only the cars that really
// moved are reported as moved.

export interface TrashOneResult {
  ok: boolean;
  error?: string;
}

export interface BatchTrashResult {
  trashed: string[];
  failed: { id: string; error?: string }[];
}

export async function trashVehiclesInBatch(
  ids: string[],
  trashOne: (id: string) => Promise<TrashOneResult>,
): Promise<BatchTrashResult> {
  const result: BatchTrashResult = { trashed: [], failed: [] };
  for (const id of ids) {
    try {
      const r = await trashOne(id);
      if (r.ok) result.trashed.push(id);
      else result.failed.push({ id, error: r.error });
    } catch {
      result.failed.push({ id });
    }
  }
  return result;
}

const vehicles = (n: number) => `${n} vehicle${n === 1 ? '' : 's'}`;

export function batchTrashSummary(result: Pick<BatchTrashResult, 'trashed'> & { failed: { id: string }[] }): string {
  const moved = result.trashed.length;
  const failed = result.failed.length;
  const head = moved === 0 ? 'No vehicles were moved.' : `${vehicles(moved)} moved to Trash.`;
  if (failed === 0) return head;
  return `${head} ${failed} could not be moved and ${failed === 1 ? 'is' : 'are'} still selected.`;
}
