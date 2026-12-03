// Leaving a Settings form that is written only by its Save button. The form state lives in the section, so
// switching section (or leaving the page) drops it: the operator is asked first, never told afterwards.
//
//   nothing unsaved        → leave at once, no question
//   "Keep editing"         → stay
//   "Discard"              → leave; the edits are dropped on purpose
//   "Save changes"         → leave only when every save succeeded (a refused save keeps the form on screen)

export type LeaveChoice = 'save' | 'discard' | 'keep';

export interface UnsavedEntry {
  /** What the section is called in the question: "Business", "your profile". */
  label: string;
  dirty: boolean;
  /** Present when the form can be saved from the question itself. */
  canSave: boolean;
}

/** The sections that would lose something if the operator left now. */
export function unsavedEntries<T extends UnsavedEntry>(entries: Iterable<T>): T[] {
  return [...entries].filter((entry) => entry.dirty);
}

/** True when leaving must ask first. */
export function needsLeaveConfirm(entries: Iterable<UnsavedEntry>): boolean {
  return unsavedEntries(entries).length > 0;
}

/** Whether to leave, given the choice made (and, for "save", whether every save went through). */
export function leaveAfterChoice(choice: LeaveChoice, saved = false): boolean {
  if (choice === 'discard') return true;
  if (choice === 'save') return saved;
  return false;
}

/** The question's words. "Save" is offered only when every unsaved form can be saved from it. */
export function leavePrompt(entries: Iterable<UnsavedEntry>): {
  title: string;
  description: string;
  canSave: boolean;
} {
  const dirty = unsavedEntries(entries);
  const labels = [...new Set(dirty.map((entry) => entry.label))];
  const names =
    labels.length <= 1 ? labels[0] ?? 'this page' : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
  return {
    title: `Save your changes to ${names}?`,
    description: "You changed something here and haven't saved it. If you leave now, the change is lost.",
    canSave: dirty.length > 0 && dirty.every((entry) => entry.canSave),
  };
}
