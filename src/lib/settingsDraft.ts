// A Settings form written only by its Save button keeps an unsaved draft for this browser tab, so leaving it
// by a route the leave question cannot stop (the sidebar, the phone bar, browser Back: the app has no route
// blocker) loses nothing. Coming back to the section puts the draft back with an "Unsaved changes restored"
// note. Saving, or choosing Discard, clears it.
//
//   form loads, a draft is waiting   → wait until the saved values are loaded, then restore it
//   form differs from what is stored → keep the draft up to date
//   form matches what is stored      → no draft
//   form unmounts while dirty        → keep the draft, unless the operator chose Save or Discard just before

export const SETTINGS_DRAFT_PREFIX = 'exotiq:settings-draft:';

/** One key per form and record: "business:<team id>", "profile:<user id>". */
export function draftStorageKey(key: string): string {
  return `${SETTINGS_DRAFT_PREFIX}${key}`;
}

type ReadStore = Pick<Storage, 'getItem'>;
type WriteStore = Pick<Storage, 'setItem' | 'removeItem'>;

/** The stored draft, or null when there is none or it cannot be read. */
export function readDraft<T>(storage: ReadStore | null, key: string): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(draftStorageKey(key));
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as { value?: T };
    return parsed && typeof parsed === 'object' && 'value' in parsed ? (parsed.value as T) : null;
  } catch {
    return null;
  }
}

export function writeDraft<T>(storage: WriteStore | null, key: string, value: T): void {
  if (!storage) return;
  try {
    storage.setItem(draftStorageKey(key), JSON.stringify({ value }));
  } catch {
    // Storage full or blocked (private mode): the leave question and the toast still cover the operator.
  }
}

export function clearDraft(storage: WriteStore | null, key: string): void {
  if (!storage) return;
  try {
    storage.removeItem(draftStorageKey(key));
  } catch {
    // As above.
  }
}

export type DraftStep = 'wait' | 'restore' | 'write' | 'clear';

/** What to do with the stored draft on this render. */
export function draftStep(input: { restorePending: boolean; ready: boolean; dirty: boolean }): DraftStep {
  if (input.restorePending) return input.ready ? 'restore' : 'wait';
  return input.dirty ? 'write' : 'clear';
}

/** On unmount: keep the draft when edits are being left behind without the operator having chosen. */
export function keepDraftOnUnmount(input: { dirty: boolean; leaving: boolean }): boolean {
  return input.dirty && !input.leaving;
}

/** The toast when a dirty form is left by a route that could not ask first. */
export function draftKeptNotice(label: string, kept: boolean): string {
  return kept
    ? `Your changes to ${label} aren't saved yet. They'll be back when you return.`
    : `Your changes to ${label} weren't saved`;
}

export const DRAFT_RESTORED_NOTICE = 'Unsaved changes restored';

/** sessionStorage, or null where it is not available. */
export function sessionDraftStore(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}
