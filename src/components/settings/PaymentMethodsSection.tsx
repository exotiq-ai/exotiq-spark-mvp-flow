import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SettingSwitchRow } from "@/components/dashboard/settings/SettingSwitchRow";
import {
  SettingsActions,
  SettingsBlock,
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings/SettingsSection";
import { useTeam } from "@/contexts/TeamContext";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { describeError } from "@/lib/describeError";
import { describeFunctionError } from "@/lib/functionError";
import { stripeConfirmState, stripeStatusBadge } from "@/lib/stripeStatusDisplay";
import { hasUnsavedChanges } from "@/lib/unsavedChanges";
import { CreditCard, Loader2, AlertCircle, ExternalLink } from "lucide-react";

const PAYMENT_METHOD_OPTIONS = [
  { id: "cash", label: "Cash", description: "Accept cash payments" },
  { id: "bank_transfer", label: "Bank transfer", description: "Wire or ACH transfer" },
  { id: "credit_card", label: "Credit/debit card", description: "Process card payments via Stripe" },
  { id: "zelle", label: "Zelle", description: "Zelle transfers" },
  { id: "venmo", label: "Venmo", description: "Venmo payments" },
  { id: "paypal", label: "PayPal", description: "PayPal payments" },
  { id: "other", label: "Other", description: "Custom payment method" },
];

const DEFAULT_METHODS = ["cash", "bank_transfer", "credit_card"];

type ConnectStatus = "not_connected" | "onboarding" | "active" | "restricted";

export const PaymentMethodsSection = () => {
  const { currentTeam, refreshTeam } = useTeam();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [enabledMethods, setEnabledMethods] = useState<string[]>(DEFAULT_METHODS);
  const [syncing, setSyncing] = useState(false);
  const [requirements, setRequirements] = useState<string[]>([]);
  const [disabledReason, setDisabledReason] = useState<string | null>(null);
  // Set when the live check with Stripe failed, so the card says the status shown is the last known
  // one instead of silently presenting it as current.
  const [syncError, setSyncError] = useState<string | null>(null);
  // True once Stripe has answered in this visit. Until then (and after a failed check) the stored status is
  // drawn as "Last recorded: …" in the neutral badge, never as a confirmed green state.
  const [confirmed, setConfirmed] = useState(false);
  const confirm = stripeConfirmState({ confirmed, failed: syncError !== null });

  const stripeAccountId = currentTeam?.stripe_account_id ?? null;
  const chargesEnabled = currentTeam?.stripe_charges_enabled ?? false;
  const payoutsEnabled = currentTeam?.stripe_payouts_enabled ?? false;
  const onboardingComplete = currentTeam?.stripe_onboarding_complete ?? false;

  const connectStatus: ConnectStatus = !stripeAccountId
    ? "not_connected"
    : chargesEnabled && payoutsEnabled
    ? "active"
    : onboardingComplete
    ? "restricted"
    : "onboarding";

  // What is stored (the defaults when nothing is): the switches below are written only by Save, so the form
  // says "Unsaved changes" while they differ.
  const [savedMethods, setSavedMethods] = useState<string[] | null>(null);

  useEffect(() => {
    if (currentTeam) {
      const settings = (currentTeam.settings as Record<string, any> | null) || null;
      const saved = settings?.accepted_payment_methods;
      if (Array.isArray(saved) && saved.length > 0) {
        setEnabledMethods(saved);
        setSavedMethods(saved);
      } else {
        setSavedMethods(DEFAULT_METHODS);
      }
    }
  }, [currentTeam]);

  const methodsUnsaved = hasUnsavedChanges(
    savedMethods ? [...savedMethods].sort() : null,
    [...enabledMethods].sort(),
  );

  const toggleMethod = (methodId: string) => {
    setEnabledMethods(prev => 
      prev.includes(methodId) 
        ? prev.filter(m => m !== methodId)
        : [...prev, methodId]
    );
  };

  const handleSave = async () => {
    if (!currentTeam) return;
    setSaving(true);
    try {
      const currentSettings = (currentTeam.settings as Record<string, any>) || {};
      const { error } = await supabase
        .from('teams')
        .update({ 
          settings: { ...currentSettings, accepted_payment_methods: enabledMethods } 
        } as any)
        .eq('id', currentTeam.id);

      if (error) throw error;
      await refreshTeam();
      toast({ title: "Payment methods updated", description: "Your accepted payment methods have been saved." });
    } catch (err) {
      toast({ title: "Couldn't save payment methods", description: describeError(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleConnectStripe = async () => {
    setConnecting(true);
    try {
      const { data, error } = await supabase.functions.invoke('stripe-connect-onboard', {
        body: { team_id: currentTeam?.id },
      });

      // Extract structured error body from non-2xx responses. The response is the error's `context`; it is
      // read from a clone so describeFunctionError below can still read the original.
      let errorBody: { error?: string; error_code?: string; action_url?: string } | null = null;
      if (error) {
        try {
          const ctx = (error as { context?: unknown })?.context as
            | { response?: unknown; clone?: unknown }
            | undefined;
          const response = (ctx?.response ?? ctx) as { clone?: () => { json: () => Promise<unknown> } } | undefined;
          if (response && typeof response.clone === 'function') {
            errorBody = (await response.clone().json()) as typeof errorBody;
          }
        } catch { /* ignore parse failure */ }
      }

      if (errorBody?.error_code === 'platform_profile_incomplete') {
        toast({
          title: "Stripe platform setup required",
          description: errorBody.error ?? "Complete your Stripe Connect platform profile to enable tenant onboarding.",
          variant: "destructive",
          action: errorBody.action_url
            ? (
                <ToastAction altText="Open Stripe settings" onClick={() => window.open(errorBody!.action_url!, '_blank')}>
                  Open Stripe
                </ToastAction>
              )
            : undefined,
        });
        return;
      }

      if (error) throw error;

      if (data?.url) {
        window.open(data.url, '_blank');
        toast({ title: "Stripe setup opened", description: "Complete your Stripe setup in the new tab. Refresh this page when done." });
      }
    } catch (err) {
      // A plain title and the function's own reason: never "Error" over the client's "non-2xx status code".
      toast({
        title: "Couldn't open Stripe setup",
        description: await describeFunctionError(err, "Stripe setup didn't start. Please try again."),
        variant: "destructive",
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleRefreshOnboarding = async () => {
    setConnecting(true);
    try {
      const { data, error } = await supabase.functions.invoke('stripe-connect-refresh', {
        body: { team_id: currentTeam?.id },
      });
      if (error) throw error;
      if (data?.url) {
        window.open(data.url, '_blank');
      }
    } catch (err) {
      toast({
        title: "Couldn't open Stripe setup",
        description: await describeFunctionError(err),
        variant: "destructive",
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleOpenDashboard = async () => {
    try {
      const { data, error } = await supabase.functions.invoke('stripe-connect-dashboard', {
        body: { team_id: currentTeam?.id },
      });
      if (error) throw error;
      if (data?.url) {
        window.open(data.url, '_blank');
      }
    } catch (err) {
      toast({
        title: "Couldn't open the Stripe Dashboard",
        description: await describeFunctionError(err),
        variant: "destructive",
      });
    }
  };

  // Pulls the account straight from Stripe rather than trusting the cached
  // flags — onboarding must resolve even if the webhook is slow or misrouted.
  const syncStatus = async (silent = false) => {
    setSyncing(true);
    try {
      const { data, error } = await supabase.functions.invoke('stripe-connect-status', {
        body: { team_id: currentTeam?.id },
      });
      if (error) throw error;

      setDisabledReason(data?.disabled_reason ?? null);
      setRequirements([...(data?.past_due ?? []), ...(data?.currently_due ?? [])]);
      setSyncError(null);
      setConfirmed(true);
      await refreshTeam();

      if (!silent) {
        toast({
          title: data?.status === 'active' ? "Payments active" : "Status refreshed",
          description:
            data?.status === 'active'
              ? "Card payments and payouts are enabled."
              : data?.status === 'not_connected'
              ? "No Stripe account connected yet."
              : "Stripe still needs a few details before payments go live.",
        });
      }
    } catch (err) {
      const message = await describeFunctionError(err, "Failed to check Stripe status.");
      // Always recorded, including the check on mount: it is shown inline under the header.
      setSyncError(message);
      if (!silent) {
        toast({
          title: "Couldn't check your Stripe status",
          description: message,
          variant: "destructive",
        });
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleRefreshStatus = () => syncStatus(false);

  // Sync once on mount so a tenant returning from Stripe sees the real state
  // without hunting for a button.
  useEffect(() => {
    if (currentTeam?.id) void syncStatus(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTeam?.id]);

  // The account's status as stored, drawn as a state only once Stripe has confirmed it in this visit.
  const recordedAccountBadge =
    connectStatus === "active"
      ? ({ label: "Active", variant: "success" } as const)
      : connectStatus === "onboarding"
      ? ({ label: "Onboarding", variant: "neutral" } as const)
      : connectStatus === "restricted"
      ? ({ label: "Restricted", variant: "warning" } as const)
      : null;
  const accountBadge = recordedAccountBadge ? stripeStatusBadge(recordedAccountBadge, confirm) : null;
  const enabledBadge = stripeStatusBadge({ label: "Enabled", variant: "success" }, confirm);

  return (
    <div className="space-y-8">
      {/* Stripe Connect */}
      <SettingsSection
        title="Payment processing"
        description="Connect your Stripe account to accept card payments, process holds, and receive payouts."
        action={
          accountBadge ? (
            <Badge variant={accountBadge.variant}>
              {connectStatus === "onboarding" && (
                <Loader2 className="w-3 h-3 mr-1 animate-spin" aria-hidden="true" />
              )}
              {accountBadge.label}
            </Badge>
          ) : undefined
        }
      >
        {/* Shown whenever the check failed, at every width: the status below is then the last one recorded. */}
        {confirm === "failed" && connectStatus !== "not_connected" && (
          <SettingsBlock
            role="alert"
            className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2 text-sm">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-warning-text" aria-hidden="true" />
              <p className="min-w-0 break-words">
                Couldn't confirm this with Stripe just now, so the status below is the last one we recorded.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0 self-start min-h-[40px] lg:min-h-0"
              onClick={handleRefreshStatus}
              disabled={syncing}
            >
              {syncing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" /> : null}
              Retry
            </Button>
          </SettingsBlock>
        )}

        {confirm === "pending" && connectStatus !== "not_connected" && (
          <SettingsBlock role="status" className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
            Confirming with Stripe…
          </SettingsBlock>
        )}

        {(requirements.length > 0 || disabledReason) && connectStatus !== "not_connected" && (
          <SettingsBlock className="space-y-1 py-4">
            <p className="text-sm font-medium">Stripe still needs:</p>
            <ul className="text-xs text-muted-foreground list-disc pl-4 space-y-0.5">
              {requirements.slice(0, 8).map((item) => (
                <li key={item}>{item.replace(/[._]/g, ' ')}</li>
              ))}
              {requirements.length === 0 && disabledReason && (
                <li>{disabledReason.replace(/[._]/g, ' ')}</li>
              )}
            </ul>
          </SettingsBlock>
        )}

        {connectStatus === "not_connected" && (
          <SettingsRow
            label="Connect your Stripe account"
            description="Set up your own Stripe Express account to accept card payments from your customers, place authorization holds for security deposits, and receive payouts directly to your bank account."
          >
            <Button onClick={handleConnectStripe} disabled={connecting} className="w-full sm:w-auto">
              {connecting ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
              ) : (
                <CreditCard className="w-4 h-4 mr-2" aria-hidden="true" />
              )}
              Connect Stripe account
            </Button>
          </SettingsRow>
        )}

        {connectStatus === "onboarding" && (
          <SettingsRow
            label="Complete your setup"
            description="Your Stripe account has been created but onboarding is not complete. Please finish the setup to start accepting payments."
          >
            <Button onClick={handleRefreshOnboarding} disabled={connecting} variant="outline">
              {connecting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" /> : null}
              Continue setup
            </Button>
            <Button onClick={handleRefreshStatus} variant="ghost" size="sm" className="min-h-[40px] lg:min-h-0" disabled={syncing}>
              {syncing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" /> : null}
              Refresh status
            </Button>
          </SettingsRow>
        )}

        {connectStatus === "active" && (
          <>
            <SettingsRow inline label="Card payments">
              <Badge variant={enabledBadge.variant}>{enabledBadge.label}</Badge>
            </SettingsRow>
            <SettingsRow inline label="Payouts">
              <Badge variant={enabledBadge.variant}>{enabledBadge.label}</Badge>
            </SettingsRow>
            <SettingsBlock className="py-4">
              <Button onClick={handleOpenDashboard} variant="outline" className="w-full sm:w-auto">
                <ExternalLink className="w-4 h-4 mr-2" aria-hidden="true" />
                View Stripe Dashboard
              </Button>
            </SettingsBlock>
          </>
        )}

        {connectStatus === "restricted" && (
          <SettingsRow
            label="Account restricted"
            description="Your Stripe account has restrictions. This may be due to pending verification. Please check your Stripe Dashboard for details."
          >
            <Button onClick={handleOpenDashboard} variant="outline">
              <ExternalLink className="w-4 h-4 mr-2" aria-hidden="true" />
              View Stripe Dashboard
            </Button>
            <Button onClick={handleRefreshStatus} variant="ghost" size="sm" className="min-h-[40px] lg:min-h-0" disabled={syncing}>
              {syncing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" /> : null}
              Refresh status
            </Button>
          </SettingsRow>
        )}
      </SettingsSection>

      {/* Accepted payment methods */}
      <SettingsSection
        title="Accepted payment methods"
        description="Choose which payment methods your business accepts."
      >
        {connectStatus !== "active" && (
          <SettingsBlock className="py-4 text-sm text-muted-foreground">
            Connect your Stripe account above to enable card payment processing. Until then, card details are recorded as reference only.
          </SettingsBlock>
        )}

        {PAYMENT_METHOD_OPTIONS.map((method) => (
          // The text is the switch's label: it names the switch and makes the whole row tappable.
          <SettingSwitchRow
            key={method.id}
            id={`payment-method-${method.id}`}
            label={
              <span className="flex items-center gap-2">
                <span>{method.label}</span>
                {method.id === "credit_card" && connectStatus === "active" && confirm === "confirmed" && (
                  <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success-text">
                    Live
                  </span>
                )}
              </span>
            }
            description={method.description}
            checked={enabledMethods.includes(method.id)}
            onCheckedChange={() => toggleMethod(method.id)}
          />
        ))}

        {/* Save: the last block of the surface, at the right, as in every Settings form. */}
        <SettingsBlock className="py-4">
          <SettingsActions unsaved={methodsUnsaved}>
            {/* While Stripe is not connected, connecting it is the page's one filled button. */}
            <Button
              onClick={handleSave}
              disabled={saving || enabledMethods.length === 0}
              variant={connectStatus === "not_connected" ? "outline" : "default"}
              className="w-full sm:w-auto"
            >
              {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" /> : null}
              Save payment methods
            </Button>
          </SettingsActions>
        </SettingsBlock>
      </SettingsSection>
    </div>
  );
};
