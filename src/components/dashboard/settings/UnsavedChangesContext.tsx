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

// Settings forms written only by Save (Business, My Account's profile, the Slack webhook) keep their edits in
// the section's own state, so switching section or leaving the page dropped them without a word. Each such
// form reports whether it is dirty; whoever switches the section asks `useConfirmLeave()` first.
//
//   <UnsavedChangesProvider>                    around the settings page (SettingsLayout)
//     const confirmLeave = useConfirmLeave();   in the page: `if (await confirmLeave()) setActiveTab(next)`
//     useReportUnsavedChanges(dirty, { label: "Business", save: handleSave })   in each form
//
// Closing the tab or reloading is covered by `beforeunload` while a form is dirty, with or without a provider.
// A form that is unmounted while dirty without having been asked (a sidebar link, the phone bar) says so in a
// toast, so a dropped edit is never silent.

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
export function useReportUnsavedChanges(
  dirty: boolean,
  options: { label: string; save?: () => Promise<boolean> },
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

  // Unmounted: stop reporting, and say so when edits were dropped without the question being asked.
  useEffect(() => {
    return () => {
      api?.report(id, null);
      if (dirtyRef.current && !api?.isLeaving()) {
        toast(`Your changes to ${labelRef.current} weren't saved`);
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
