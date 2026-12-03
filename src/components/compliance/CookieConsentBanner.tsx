// Cookie consent v2
// First-visit (and after version bump) banner offering Accept all / Reject
// all / Customize. Choices persisted to localStorage AND, when a user is
// signed in, appended to terms_acceptances (document_type='cookie_consent_v2')
// for the legally required immutable ledger entry.
//
// Today the app loads zero third-party trackers. This component is the
// gate that keeps that promise testable: any future SDK must check
// `useCookieConsent().categories.analytics` (or .marketing) before loading.

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Cookie } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { LEGAL_DOCS } from "@/lib/legal/versions";

export type CookieCategories = {
  necessary: true;
  functional: boolean;
  analytics: boolean;
  marketing: boolean;
};

const LS_KEY = "exotiq.cookie_consent.v2";

interface StoredConsent {
  version: string;
  decided_at: string;
  categories: CookieCategories;
}

function readStored(): StoredConsent | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredConsent;
    if (parsed.version !== LEGAL_DOCS.cookies.version) return null;
    return parsed;
  } catch {
    return null;
  }
}

function persist(categories: CookieCategories) {
  const payload: StoredConsent = {
    version: LEGAL_DOCS.cookies.version,
    decided_at: new Date().toISOString(),
    categories,
  };
  localStorage.setItem(LS_KEY, JSON.stringify(payload));
  void recordLedger(payload);
}

async function recordLedger(payload: StoredConsent) {
  try {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    await (supabase.from("terms_acceptances") as any).insert({
      user_id: u.user.id,
      event_type: "cookie_consent_v2",
      acceptance_method: "banner",
      accepted_at: payload.decided_at,
      user_agent: navigator.userAgent,
      consent_statement: `Cookie preferences set: ${JSON.stringify(payload.categories)}`,
      documents_accepted: [
        { document_type: "cookies", version: payload.version, categories: payload.categories },
      ],
    });
  } catch {
    // Non-blocking; localStorage is the source of truth at runtime.
  }
}

export function getCookieConsent(): CookieCategories | null {
  return readStored()?.categories ?? null;
}

export const CookieConsentBanner = () => {
  const [open, setOpen] = useState(false);
  const [customize, setCustomize] = useState(false);
  const [cats, setCats] = useState<CookieCategories>({
    necessary: true,
    functional: false,
    analytics: false,
    marketing: false,
  });

  useEffect(() => {
    if (!readStored()) setOpen(true);
  }, []);

  const accept = (c: CookieCategories) => {
    persist(c);
    setOpen(false);
    setCustomize(false);
  };

  if (!open) return null;

  return (
    <>
      {/* Phones: 88 px up, clear of the bottom navigation bar. From 768 px there is no bottom bar,
          so the banner sits at the bottom edge (it used to float 88 px up at every width, across
          the middle of the page). z-[45]: above the phone "+" button (z-40), below the bottom
          bar and dialogs (z-50). */}
      <div
        className="fixed inset-x-0 z-[45] px-3 sm:p-4 pointer-events-none bottom-[calc(env(safe-area-inset-bottom,0px)_+_88px)] md:bottom-0"
        data-testid="cookie-consent-banner"
      >
        {/* A named region, so a screen reader lists it and can jump to it (not a dialog: the page
            stays usable behind it). */}
        <div
          role="region"
          aria-label="Cookie preferences"
          className="mx-auto max-w-3xl rounded-lg border border-border bg-background shadow-md p-3 sm:p-4 pointer-events-auto"
        >
          <div className="flex items-start gap-3">
            <Cookie className="h-5 w-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">Cookie preferences</p>
              <p className="text-xs text-muted-foreground mt-1">
                We use strictly necessary cookies to run the app. Functional,
                analytics, and marketing cookies are off until you turn them on.
                See our{" "}
                <a href="/cookies" className="underline">
                  Cookie Policy
                </a>
                .
              </p>
              {/* Reject all and Accept all carry the same weight (owner decision, council round 4):
                  on a phone they share the first row at equal width, and Customize, the quieter
                  third option, sits on the row beneath. From 640 px one row, Customize first.
                  40 px below lg. */}
              <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <Button
                  size="sm"
                  variant="ghost"
                  data-testid="cookie-customize"
                  className="order-last col-span-2 h-10 justify-self-start sm:order-first lg:h-9"
                  onClick={() => setCustomize(true)}
                >
                  Customize
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  data-testid="cookie-reject-all"
                  className="h-10 w-full sm:w-auto lg:h-9"
                  onClick={() =>
                    accept({
                      necessary: true,
                      functional: false,
                      analytics: false,
                      marketing: false,
                    })
                  }
                >
                  Reject all
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  data-testid="cookie-accept-all"
                  className="h-10 w-full sm:w-auto lg:h-9"
                  onClick={() =>
                    accept({
                      necessary: true,
                      functional: true,
                      analytics: true,
                      marketing: true,
                    })
                  }
                >
                  Accept all
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Dialog open={customize} onOpenChange={setCustomize}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Cookie preferences</DialogTitle>
            <DialogDescription>
              Choose the categories you allow. Strictly necessary cookies
              cannot be disabled because they keep you signed in.
            </DialogDescription>
          </DialogHeader>

          <ul className="space-y-3 py-2">
            <Row
              title="Strictly necessary"
              desc="Authentication, session, CSRF, load balancing, your consent choices."
              checked
              locked
            />
            <Row
              title="Functional"
              desc="Remembers UI preferences such as dashboard layout and locale."
              checked={cats.functional}
              testId="cookie-functional-toggle"
              onToggle={(v) => setCats({ ...cats, functional: v })}
            />
            <Row
              title="Analytics"
              desc="Internal analytics only. We do not load third-party trackers today."
              checked={cats.analytics}
              testId="cookie-analytics-toggle"
              onToggle={(v) => setCats({ ...cats, analytics: v })}
            />
            <Row
              title="Marketing"
              desc="Used for attribution if/when we run paid campaigns. Off today."
              checked={cats.marketing}
              testId="cookie-marketing-toggle"
              onToggle={(v) => setCats({ ...cats, marketing: v })}
            />
          </ul>

          <DialogFooter>
            <Button variant="outline" onClick={() => accept({ necessary: true, functional: false, analytics: false, marketing: false })}>
              Reject all
            </Button>
            <Button data-testid="cookie-save-preferences" onClick={() => accept(cats)}>Save preferences</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

const Row = ({
  title,
  desc,
  checked,
  onToggle,
  locked,
  testId,
}: {
  title: string;
  desc: string;
  checked: boolean;
  onToggle?: (v: boolean) => void;
  locked?: boolean;
  testId?: string;
}) => (
  <li className="flex items-start justify-between gap-3 rounded-md border border-border/60 p-3">
    <div className="min-w-0">
      <p className="text-sm font-medium">{title}</p>
      <p className="text-xs text-muted-foreground mt-0.5">{desc}</p>
    </div>
    <Switch
      checked={checked}
      disabled={locked}
      data-testid={testId}
      onCheckedChange={(v) => onToggle?.(v)}
      aria-label={`Toggle ${title}`}
    />
  </li>
);
