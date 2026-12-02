import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { SettingsBlock, SettingsRow, SettingsSection, SettingsSurface } from "./SettingsSection";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CreditCard, Download, Loader2, AlertTriangle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useBillingStatus, TIER_BOUNDS, ENTERPRISE_THRESHOLD } from "@/hooks/useBillingStatus";
import { formatTeamDate } from "@/lib/teamDateTime";
import { ActivateSubscriptionDialog } from "@/components/billing/ActivateSubscriptionDialog";
import { Celebration } from "@/components/common/MicroInteractions";

const money = (n: number) => `$${Math.round(n).toLocaleString()}`;

// "Nov 12, 2026", the one date format of Settings and Team Hub (src/lib/teamDateTime.ts).
const formatDate = (d: Date | null) => (d ? formatTeamDate(d) : "—");

export const SubscriptionSection = () => {
  const { toast } = useToast();
  const { checkSubscription } = useAuth();
  const billing = useBillingStatus();
  const [isLoading, setIsLoading] = useState(false);
  const [activateOpen, setActivateOpen] = useState(false);
  const [showCelebration, setShowCelebration] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (searchParams.get("subscription") === "success") {
      setShowCelebration(true);
      searchParams.delete("subscription");
      searchParams.delete("session_id");
      setSearchParams(searchParams, { replace: true });
      checkSubscription();
    }
  }, []);

  const handleManageBilling = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("customer-portal");
      if (error) throw error;
      if (data?.url) window.open(data.url, "_blank");
    } catch {
      toast({
        title: "Couldn't open billing",
        description: "Please try again in a moment.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const bounds = billing.tier === "enterprise" ? null : TIER_BOUNDS[billing.tier];
  const monthly = bounds ? bounds.perVehicle.month * billing.fleetCount : null;
  const annual = bounds ? bounds.perVehicle.year * billing.fleetCount : null;

  // Quiet state badges: green for a good standing, amber for a payment to fix, red for a stopped account,
  // the primary tint for the trial, neutral before activation.
  const TINT_PRIMARY = "border-transparent bg-primary/10 text-primary-text";
  const TINT_DESTRUCTIVE = "border-transparent bg-destructive/10 text-destructive-text";
  const statusBadge = ((): { label: string; variant: "success" | "warning" | "neutral" | "outline"; className?: string } => {
    switch (billing.state) {
      case "grandfathered":
        return { label: "Included", variant: "success" };
      case "trialing":
        return {
          label:
            billing.daysLeftInTrial !== null
              ? `Free trial — ${billing.daysLeftInTrial} ${billing.daysLeftInTrial === 1 ? "day" : "days"} left`
              : "Free trial",
          variant: "outline",
          className: TINT_PRIMARY,
        };
      case "active":
        return { label: "Active", variant: "success" };
      case "past_due":
        return { label: "Payment failed", variant: "warning" };
      case "unpaid":
        return { label: "Paused", variant: "outline", className: TINT_DESTRUCTIVE };
      case "canceled":
        return { label: "Cancelled", variant: "outline", className: TINT_DESTRUCTIVE };
      default:
        return { label: "Not activated", variant: "neutral" };
    }
  })();

  const paymentTrouble = billing.state === "past_due" || billing.state === "unpaid";
  // One filled button on the page: when a notice above carries the next step, the plan's own buttons are outlined.
  const noticeHasPrimary = billing.needsActivation || paymentTrouble;
  const VALUE = "text-sm font-semibold text-foreground tabular-nums text-right";
  const showsPrice = !billing.isGrandfathered && monthly !== null && annual !== null;

  return (
    <div className="space-y-8">
      <Celebration
        trigger={showCelebration}
        message="You're all set 🚀"
        variant="milestone"
        onComplete={() => setShowCelebration(false)}
      />

      {/* Needs a card */}
      {billing.needsActivation && (
        <SettingsSurface className="space-y-3 border-primary/30 p-5">
          <div>
            <h2 className="text-base font-semibold">Add a card to finish setting up</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Your first 30 days are free. Until a card is on file you can build out your fleet
              and settings, but you can't take bookings or payments.
            </p>
          </div>
          <Button onClick={() => setActivateOpen(true)}>Activate account</Button>
        </SettingsSurface>
      )}

      {/* Payment trouble */}
      {paymentTrouble && (
        <SettingsSurface className="flex items-start gap-3 border-destructive/40 p-5">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive-text" aria-hidden="true" />
          <div className="flex-1 space-y-3">
            <div>
              <h2 className="text-base font-semibold">
                {billing.state === "past_due" ? "Your last payment didn't go through" : "Your account is paused"}
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {billing.state === "past_due"
                  ? "We'll try again shortly. Updating your card now avoids any interruption."
                  : "New bookings and payments are on hold until the balance is settled."}
              </p>
            </div>
            <Button onClick={handleManageBilling} disabled={isLoading}>
              {isLoading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <CreditCard className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              Update payment method
            </Button>
          </div>
        </SettingsSurface>
      )}

      {/* Plan summary: three facts as rows, the figure at the right */}
      <SettingsSection
        title="Your plan"
        description="Priced on the vehicles in your fleet — it adjusts on its own."
        action={
          <Badge variant={statusBadge.variant} className={statusBadge.className}>
            {statusBadge.label}
          </Badge>
        }
      >
        <SettingsRow
          inline
          label="Plan"
          description={
            bounds && (
              <span className="tabular-nums">
                {bounds.min}–{bounds.max} vehicles · {money(bounds.perVehicle.month)} per vehicle
                monthly
              </span>
            )
          }
        >
          <span className={VALUE}>{billing.tierLabel}</span>
        </SettingsRow>

        <SettingsRow
          inline
          label="Vehicles"
          description={
            billing.billedQuantity !== null &&
            billing.billedQuantity !== billing.fleetCount && (
              <span className="tabular-nums">
                Billing {billing.billedQuantity} today — the change applies on your next bill.
              </span>
            )
          }
        >
          <span className={VALUE}>{billing.fleetCount}</span>
        </SettingsRow>

        <SettingsRow
          inline
          label={billing.onTrial ? "First charge" : "Next charge"}
          description={
            (showsPrice || billing.cancelAtPeriodEnd) && (
              <>
                {showsPrice && (
                  <span className="block tabular-nums">
                    {billing.billingInterval === "year"
                      ? `${money(annual)} per year`
                      : `${money(monthly)} per month`}
                  </span>
                )}
                {billing.cancelAtPeriodEnd && (
                  <span className="block text-destructive-text">Cancels at the end of this period.</span>
                )}
              </>
            )
          }
        >
          <span className={VALUE}>
            {billing.isGrandfathered
              ? "Not billed"
              : formatDate(billing.onTrial ? billing.trialEnd : billing.nextChargeAt)}
          </span>
        </SettingsRow>

        {billing.isGrandfathered ? (
          <SettingsBlock className="py-4 text-sm text-muted-foreground">
            Your workspace is on our founding-operator terms — nothing to pay and nothing to set
            up. We'll always tell you first if that changes.
          </SettingsBlock>
        ) : (
          <SettingsBlock className="flex flex-col gap-3 py-4 sm:flex-row">
            {billing.needsActivation ? (
              <Button variant="outline" className="w-full sm:w-auto" onClick={() => setActivateOpen(true)}>
                Activate account
              </Button>
            ) : (
              <>
                <Button
                  variant={noticeHasPrimary ? "outline" : "default"}
                  onClick={handleManageBilling}
                  disabled={isLoading}
                  className="w-full sm:w-auto"
                >
                  {isLoading ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <CreditCard className="mr-2 h-4 w-4" aria-hidden="true" />
                  )}
                  Manage billing
                </Button>
                <Button variant="outline" className="w-full sm:w-auto" onClick={handleManageBilling}>
                  <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                  Invoices &amp; receipts
                </Button>
              </>
            )}
          </SettingsBlock>
        )}
      </SettingsSection>

      {/* How pricing works */}
      <SettingsSection title="How your price is worked out">
        <SettingsBlock>
        <ul className="space-y-2 text-sm text-muted-foreground">
          <li>
            Up to {TIER_BOUNDS.pro.max} vehicles: {money(TIER_BOUNDS.pro.perVehicle.month)} per
            vehicle each month.
          </li>
          <li>
            {TIER_BOUNDS.business.min}–{TIER_BOUNDS.business.max} vehicles:{" "}
            {money(TIER_BOUNDS.business.perVehicle.month)} per vehicle each month.
          </li>
          <li>Annual billing gives you two months free.</li>
          <li>
            Add or retire vehicles whenever you like — we recount before each bill, so you only pay
            for what you actually run.
          </li>
          <li>
            Over {ENTERPRISE_THRESHOLD} vehicles we price it with you directly, so nothing is
            charged automatically at that size.
          </li>
        </ul>
        </SettingsBlock>
      </SettingsSection>

      <ActivateSubscriptionDialog open={activateOpen} onOpenChange={setActivateOpen} />
    </div>
  );
};
