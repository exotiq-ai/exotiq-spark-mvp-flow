import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { leaveAfterChoice, leavePrompt, needsLeaveConfirm, unsavedEntries, type LeaveChoice } from "@/lib/unsavedLeave";
import {
  DRAFT_RESTORED_NOTICE,
  clearDraft,
  draftKeptNotice,
  draftStep,
  keepDraftOnUnmount,
  readDraft,
  sessionDraftStore,
  writeDraft,
} from "@/lib/settingsDraft";

// Settings forms written only by Save (Business, My Account's profile, the Slack webhook) keep their edits in
// the section's own state, so switching section or leaving the page dropped them without a word. Each such
// form reports whether it is dirty; whoever switches the section asks `useConfirmLeave()` first.
//
//   <UnsavedChangesProvider>                    around the settings page (SettingsLayout)
//     const confirmLeave = useConfirmLeave();   in the page: `if (await confirmLeave()) setActiveTab(next)`
//     useReportUnsavedChanges(dirty, { label: "Business", save: handleSave })   in each form
//
// Closing the tab or reloading is covered by `beforeunload` while a form is dirty, with or without a provider.
// A link inside a form goes through `useConfirmLeave()` too (GuardedLink). The routes nothing can stop (the
// sidebar, the phone bar, browser Back: the app has no route blocker) lose nothing either: a form that passes
// `draft` keeps its unsaved values for this tab and gets them back, with a note, when the operator returns
// (src/lib/settingsDraft.ts). Saving or choosing Discard clears the draft.

interface Registration {
  label: string;
  dirty: boolean;
  /** Resolves true when the form was saved. */
  save?: () => Promise<boolean>;
}

interface UnsavedChangesApi {
  report: (id: string, registration: Registration | null) => void;
  confirmLeave: () => Promise<boolean>;
  /** True just after the operator chose to leave (Save or Discard): the forms then unmount quietly. */
  isLeaving: () => boolean;
}

const UnsavedChangesContext = createContext<UnsavedChangesApi | null>(null);

// Long enough for the section switch that follows the answer to commit.
const LEAVING_WINDOW_MS = 1500;

interface PendingPrompt {
  ids: string[];
  resolve: (leave: boolean) => void;
}

export const UnsavedChangesProvider = ({ children }: { children: ReactNode }) => {
  const registrations = useRef(new Map<string, Registration>());
  const leavingUntil = useRef(0);
  const [pending, setPending] = useState<PendingPrompt | null>(null);
  const [saving, setSaving] = useState(false);

  const report = useCallback((id: string, registration: Registration | null) => {
    if (registration) registrations.current.set(id, registration);
    else registrations.current.delete(id);
  }, []);

  const confirmLeave = useCallback(() => {
    const entries = [...registrations.current.entries()].map(([id, r]) => ({
      id,
      label: r.label,
      dirty: r.dirty,
      canSave: Boolean(r.save),
    }));
    if (!needsLeaveConfirm(entries)) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      setPending({ ids: unsavedEntries(entries).map((entry) => entry.id), resolve });
    });
  }, []);

  const isLeaving = useCallback(() => Date.now() < leavingUntil.current, []);

  const answer = async (choice: LeaveChoice) => {
    if (!pending) return;
    let saved = false;
    if (choice === "save") {
      setSaving(true);
      try {
        const results = await Promise.all(
          pending.ids.map((id) => registrations.current.get(id)?.save?.() ?? Promise.resolve(false)),
        );
        saved = results.every(Boolean);
      } finally {
        setSaving(false);
      }
    }
    const leave = leaveAfterChoice(choice, saved);
    // A refused save keeps the question open: the form's own toast says why, and the operator can still
    // discard or keep editing.
    if (choice === "save" && !leave) return;
    if (leave) leavingUntil.current = Date.now() + LEAVING_WINDOW_MS;
    pending.resolve(leave);
    setPending(null);
  };

  const prompt = pending
    ? leavePrompt(
        pending.ids.map((id) => {
          const r = registrations.current.get(id);
          return { label: r?.label ?? "this page", dirty: true, canSave: Boolean(r?.save) };
        }),
      )
    : null;

  const api = useMemo(() => ({ report, confirmLeave, isLeaving }), [report, confirmLeave, isLeaving]);

  return (
    <UnsavedChangesContext.Provider value={api}>
      {children}
      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open && !saving) void answer("keep");
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{prompt?.title}</AlertDialogTitle>
            <AlertDialogDescription>{prompt?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel disabled={saving}>Keep editing</AlertDialogCancel>
            <Button variant="outline" onClick={() => void answer("discard")} disabled={saving}>
              Discard changes
            </Button>
            {prompt?.canSave && (
              <Button onClick={() => void answer("save")} disabled={saving}>
                {saving ? "Saving…" : "Save changes"}
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </UnsavedChangesContext.Provider>
  );
};

/**
 * Ask before leaving the current section. Resolves true when it is fine to go (nothing unsaved, or the
 * operator chose Save or Discard), false to stay. Without a provider it always resolves true.
 */
export function useConfirmLeave(): () => Promise<boolean> {
  const api = useContext(UnsavedChangesContext);
  return api?.confirmLeave ?? confirmLeaveWithoutProvider;
}

const confirmLeaveWithoutProvider = () => Promise.resolve(true);

/**
 * A form reports whether it differs from what is stored. `label` names the form in the question
 * ("Business"); `save` lets the question save it (resolve true on success).
 */
export interface SettingsDraftOptions<T> {
  /** One key per form and record ("business:<team id>"); null until the record is known. */
  key: string | null;
  /** The form's current values. */
  value: T;
  /** True once the saved values are on the form: a waiting draft is restored after that, never before. */
  ready: boolean;
  /** Puts a kept draft back on the form. */
  restore: (value: T) => void;
  /** Whether a kept draft differs from what is stored (no "restored" note for a draft that changes nothing). */
  differs: (value: T) => boolean;
}

export function useReportUnsavedChanges<T = unknown>(
  dirty: boolean,
  options: { label: string; save?: () => Promise<boolean>; draft?: SettingsDraftOptions<T> },
): void {
  const api = useContext(UnsavedChangesContext);
  const id = useId();
  const saveRef = useRef(options.save);
  saveRef.current = options.save;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const labelRef = useRef(options.label);
  labelRef.current = options.label;
  const hasSave = Boolean(options.save);

  useEffect(() => {
    api?.report(id, {
      label: options.label,
      dirty,
      save: hasSave ? () => saveRef.current?.() ?? Promise.resolve(false) : undefined,
    });
  }, [api, id, dirty, options.label, hasSave]);

  // The draft kept for this tab (see settingsDraft.ts).
  const draft = options.draft;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const draftKey = draft?.key ?? null;
  const draftKeyRef = useRef(draftKey);
  draftKeyRef.current = draftKey;
  // A draft found when the form (or its record) first appears, waiting for the saved values to load.
  const pendingRestore = useRef<{ key: string; value: T } | null>(null);
  const readFor = useRef<string | null>(null);
  if (draftKey && readFor.current !== draftKey) {
    readFor.current = draftKey;
    const stored = readDraft<T>(sessionDraftStore(), draftKey);
    pendingRestore.current = stored === null ? null : { key: draftKey, value: stored };
  }
  const draftJson = draft ? JSON.stringify(draft.value) : "";
  const draftReady = Boolean(draft?.ready);

  useEffect(() => {
    const current = draftRef.current;
    if (!current?.key) return;
    const pending = pendingRestore.current?.key === current.key ? pendingRestore.current : null;
    const step = draftStep({ restorePending: pending !== null, ready: draftReady, dirty });
    if (step === "wait") return;
    if (step === "restore" && pending) {
      pendingRestore.current = null;
      if (current.differs(pending.value)) {
        current.restore(pending.value);
        toast(DRAFT_RESTORED_NOTICE, {
          description: `You left ${labelRef.current} before saving. Save or discard the changes below.`,
        });
      } else {
        clearDraft(sessionDraftStore(), current.key);
      }
      return;
    }
    if (step === "write") writeDraft(sessionDraftStore(), current.key, current.value);
    else clearDraft(sessionDraftStore(), current.key);
  }, [draftKey, draftJson, draftReady, dirty]);

  // Unmounted: stop reporting. When edits are left behind without the question being asked, the draft is kept
  // (if the form keeps one) and a toast says so; after Save or Discard in the question, the form goes quietly.
  useEffect(() => {
    return () => {
      api?.report(id, null);
      const leaving = api?.isLeaving() ?? false;
      const key = draftKeyRef.current;
      const kept = key !== null && keepDraftOnUnmount({ dirty: dirtyRef.current, leaving });
      // A draft still waiting to be restored (the form left before its saved values loaded) stays.
      if (key !== null && !kept && !pendingRestore.current) clearDraft(sessionDraftStore(), key);
      if (dirtyRef.current && !leaving) {
        toast(draftKeptNotice(labelRef.current, kept));
      }
    };
  }, [api, id]);

  // Closing the tab or reloading while dirty: the browser's own "Leave site?" question.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
}
