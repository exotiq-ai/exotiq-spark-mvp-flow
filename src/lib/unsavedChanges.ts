// "Unsaved changes" beside a Save button: true when what is on the form differs from what was last loaded or
// saved. Settings forms with switches look instant but are only written by Save, so the form says when there
// is something to save.

const stable = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, stable(v)]),
    );
  }
  return value;
};

/**
 * Compares two form snapshots by value, whatever the key order. `saved` is null until the first load has
 * finished: nothing can be unsaved before there is something to compare with.
 */
export function hasUnsavedChanges<T>(saved: T | null | undefined, current: T): boolean {
  if (saved === null || saved === undefined) return false;
  return JSON.stringify(stable(saved)) !== JSON.stringify(stable(current));
}
