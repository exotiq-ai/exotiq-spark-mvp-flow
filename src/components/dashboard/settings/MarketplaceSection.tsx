import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTeam } from '@/contexts/TeamContext';
import { useUserRole } from '@/hooks/useUserRole';
import {
  useMarketplaceReadiness,
  useMarketplaceFeeStatus,
  CHECK_LABELS,
  VEHICLE_CHECK_LABELS,
  VEHICLE_SUGGESTION_LABELS,
} from '@/hooks/useMarketplaceReadiness';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import {
  Store,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  ChevronRight,
  ExternalLink,
  Copy,
  Car,
  ArrowRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { renterStorefrontUrl, renterStorefrontDisplayUrl } from '@/lib/renterApp';
import { describeError } from '@/lib/describeError';
import { orderVehiclesForReadiness, vehicleListingLabel } from '@/lib/marketplaceReadinessDisplay';

const CTA_PATHS: Record<string, string> = {
  stripe_charges_enabled: '/dashboard/settings?tab=payments',
  stripe_payouts_enabled: '/dashboard/settings?tab=payments',
  logo_set: '/dashboard/settings?tab=business',
  business_name_set: '/dashboard/settings?tab=business',
  business_address_set: '/dashboard/settings?tab=business',
  owner_email_set: '/dashboard/settings?tab=account',
  terms_accepted: '/dashboard/settings?tab=legal',
  has_ready_vehicle: '/dashboard/fleet',
};

const CTA_LABELS: Record<string, string> = {
  stripe_charges_enabled: 'Go to Payments',
  stripe_payouts_enabled: 'Go to Payments',
  logo_set: 'Update business profile',
  business_name_set: 'Update business profile',
  business_address_set: 'Update business profile',
  owner_email_set: 'Update account',
  terms_accepted: 'Review legal terms',
  has_ready_vehicle: 'Open Fleet',
};

export const MarketplaceSection = () => {
  const { currentTeam } = useTeam();
  const { isOwnerOrAdmin } = useUserRole();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [requesting, setRequesting] = useState(false);
  // A finished checklist folds to its "9/9 complete" line; the vehicle list opens on what still needs work.
  const [showFinishedChecklist, setShowFinishedChecklist] = useState(false);
  const [vehicleFilter, setVehicleFilter] = useState<'not_ready' | 'all' | null>(null);

  const teamId = currentTeam?.id;
  const { data, isLoading, error, refetch } = useMarketplaceReadiness(teamId);
  const { data: feeRow, refetch: refetchFee } = useMarketplaceFeeStatus(teamId);

  const handleNavigate = (path: string) => {
    navigate(path);
  };

  const handleRequestReview = async () => {
    if (!teamId) return;
    setRequesting(true);
    try {
      const { error: rpcError } = await supabase.rpc('request_marketplace_inclusion', {
        _team_id: teamId,
      });
      if (rpcError) throw rpcError;
      await refetchFee();
      toast({
        title: 'Review requested',
        description: 'Your marketplace review request has been submitted. We will notify you once it is approved.',
      });
    } catch (err: unknown) {
      toast({
        title: 'Request failed',
        description: describeError(err, 'Could not submit review request.'),
        variant: 'destructive',
      });
    } finally {
      setRequesting(false);
    }
  };

  if (!isOwnerOrAdmin) {
    return (
      <Card className="p-6">
        <div className="text-sm text-muted-foreground">
          Only team owners or admins can view marketplace settings.
        </div>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-8">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading marketplace readiness…
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="p-6 border-destructive/50">
        <div role="alert" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>Couldn't load marketplace readiness. {describeError(error, '')}</span>
          </div>
          <Button variant="outline" size="sm" className="shrink-0 self-start" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      </Card>
    );
  }

  const entries = Object.entries(data.team_checks ?? {});
  const passing = entries.filter(([, v]) => !!v).length;
  const progress = entries.length ? Math.round((passing / entries.length) * 100) : 0;
  const isLive = feeRow?.marketplace_visible && feeRow?.marketplace_request_status === 'approved';
  const isRequested = feeRow?.marketplace_request_status === 'requested';
  const isRejected = feeRow?.marketplace_request_status === 'rejected';
  const isReady = data.real_ready ?? data.ready;
  const feeConfirmed = !!feeRow?.platform_fee_confirmed_at;
  const checklistDone = entries.length > 0 && passing === entries.length;
  const checklistOpen = !checklistDone || showFinishedChecklist;

  const vehicles = orderVehiclesForReadiness(data.vehicles ?? []);
  const notReadyVehicles = vehicles.filter((vehicle) => !vehicle.ready);
  const activeVehicleFilter = notReadyVehicles.length === 0 ? 'all' : vehicleFilter ?? 'not_ready';
  const shownVehicles = activeVehicleFilter === 'not_ready' ? notReadyVehicles : vehicles;

  return (
    <div className="space-y-6">
      {/* Status header */}
      <Card className="p-6">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-xl bg-primary/10 shrink-0">
            <Store className="h-6 w-6 text-primary" aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-semibold">Public marketplace</h2>
              {isLive ? (
                <Badge className="bg-success/10 text-success border-success/30 hover:bg-success/10">Live</Badge>
              ) : isRequested ? (
                <Badge variant="outline">Review pending</Badge>
              ) : isRejected ? (
                <Badge variant="destructive">Rejected</Badge>
              ) : (
                <Badge variant="outline">Not visible</Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {isLive
                ? 'Your team is visible on the public marketplace and can receive online bookings.'
                : isRequested
                ? 'Your team is under review. You will be notified once approved.'
                : isRejected
                ? `Your request was rejected: ${feeRow?.marketplace_rejection_reason || 'No reason provided'}. Address the feedback and request again.`
                : 'Complete the go-live checklist to request review and appear on the public marketplace.'}
            </p>
            {feeRow?.slug && isLive && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(renterStorefrontUrl(feeRow.slug), '_blank')}
                >
                  <ExternalLink className="h-4 w-4 mr-2" aria-hidden="true" />
                  Open public storefront
                </Button>
                <code className="text-xs text-muted-foreground select-all break-all">
                  {renterStorefrontDisplayUrl(feeRow.slug)}
                </code>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(renterStorefrontUrl(feeRow.slug));
                      toast({ title: 'Storefront link copied' });
                    } catch {
                      toast({ title: 'Could not copy the link', variant: 'destructive' });
                    }
                  }}
                >
                  <Copy className="h-4 w-4 mr-2" aria-hidden="true" />
                  Copy link
                </Button>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Go-live checklist */}
      <Card className="p-6 space-y-5">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-semibold">Go-live checklist</h3>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-sm text-muted-foreground tabular-nums">{passing}/{entries.length} complete</span>
              {checklistDone && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-10 md:h-7 px-2 text-xs"
                  aria-expanded={showFinishedChecklist}
                  aria-controls="marketplace-go-live-checklist"
                  onClick={() => setShowFinishedChecklist((open) => !open)}
                >
                  {showFinishedChecklist ? 'Hide' : 'Show'}
                </Button>
              )}
            </div>
          </div>
          <Progress value={progress} className="h-2" aria-label="Go-live checklist progress" />
        </div>

        {checklistOpen && (
        <div id="marketplace-go-live-checklist" className="grid gap-2">
          {entries.map(([key, ok]) => {
            const ctaPath = CTA_PATHS[key];
            return (
              <div
                key={key}
                className={cn(
                  'flex items-start gap-3 p-3 rounded-lg border',
                  ok ? 'bg-muted/30 border-border' : 'bg-background border-border'
                )}
              >
                {ok ? (
                  <CheckCircle2 className="h-5 w-5 text-success mt-0.5 flex-shrink-0" aria-label="Done" />
                ) : (
                  <XCircle className="h-5 w-5 text-destructive mt-0.5 flex-shrink-0" aria-label="Not done" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">{CHECK_LABELS[key] ?? key}</span>
                    {!ok && ctaPath && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-10 md:h-7 px-2 text-xs w-fit"
                        onClick={() => handleNavigate(ctaPath)}
                      >
                        {CTA_LABELS[key] ?? 'Fix'}
                        <ChevronRight className="h-3.5 w-3.5 ml-1" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                  {!ok && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {key === 'stripe_charges_enabled' && 'Card payments must be enabled before renters can check out.'}
                      {key === 'stripe_payouts_enabled' && 'Payouts must be enabled so rental revenue can reach your bank account.'}
                      {key === 'logo_set' && 'Your logo appears on the marketplace listing and receipts.'}
                      {key === 'business_name_set' && 'Your business name is shown to renters on the public storefront.'}
                      {key === 'business_address_set' && 'A business address is required for tax invoices and receipts.'}
                      {key === 'owner_email_set' && 'The owner email is used for critical account notifications.'}
                      {key === 'terms_accepted' && 'You must accept the operator terms before going live.'}
                      {key === 'not_demo' && 'Demo accounts cannot appear on the marketplace.'}
                      {key === 'has_ready_vehicle' && 'At least one vehicle must have a hero photo, rate, location, and status set.'}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        )}

        {/* Platform fee card */}
        <div className="p-4 rounded-lg border border-border bg-muted/30 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {feeConfirmed ? (
                <CheckCircle2 className="h-4 w-4 text-success" aria-label="Done" />
              ) : (
                <XCircle className="h-4 w-4 text-destructive" aria-label="Not done" />
              )}
              <span className="text-sm font-medium">Platform fee acknowledged</span>
            </div>
            {feeRow?.platform_fee_percent != null && (
              <Badge variant="outline" className="text-xs">{Number(feeRow.platform_fee_percent).toFixed(2)}%</Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Exotiq charges a platform fee on the rental subtotal for marketplace bookings. This is set by your account representative.
          </p>
          {!feeConfirmed && (
            <p className="text-xs text-destructive/80">
              Your platform fee has not been confirmed yet. Submit a review request once the rest of the checklist is complete.
            </p>
          )}
        </div>

        {/* Request review CTA */}
        {!isLive && (
          <div className="pt-2">
            <Button
              onClick={handleRequestReview}
              disabled={requesting || isRequested}
              className="w-full sm:w-auto"
            >
              {requesting ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowRight className="h-4 w-4 mr-2" aria-hidden="true" />
              )}
              {isRequested ? 'Review requested' : isRejected ? 'Request review again' : 'Request marketplace review'}
            </Button>
            {isRequested && (
              <p className="text-xs text-muted-foreground mt-2">
                Requested {feeRow?.marketplace_requested_at ? new Date(feeRow.marketplace_requested_at).toLocaleString() : 'recently'}
              </p>
            )}
          </div>
        )}
      </Card>

      {/* Vehicle readiness */}
      <Card className="p-6 space-y-4">
        <CardHeader className="p-0">
          <div className="flex items-center gap-2">
            <Car className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            <CardTitle className="text-base">Vehicle readiness</CardTitle>
          </div>
          <CardDescription className="p-0">
            {data.ready_vehicle_count} of {vehicles.length} vehicles are ready to publish.
          </CardDescription>
        </CardHeader>

        {vehicles.length > 0 && notReadyVehicles.length > 0 && (
          <div role="group" aria-label="Vehicles to show" className="flex flex-wrap gap-2">
            <Button
              variant={activeVehicleFilter === 'not_ready' ? 'default' : 'outline'}
              size="sm"
              className="min-h-[40px] md:min-h-0 tabular-nums"
              aria-pressed={activeVehicleFilter === 'not_ready'}
              onClick={() => setVehicleFilter('not_ready')}
            >
              Not ready ({notReadyVehicles.length})
            </Button>
            <Button
              variant={activeVehicleFilter === 'all' ? 'default' : 'outline'}
              size="sm"
              className="min-h-[40px] md:min-h-0 tabular-nums"
              aria-pressed={activeVehicleFilter === 'all'}
              onClick={() => setVehicleFilter('all')}
            >
              All ({vehicles.length})
            </Button>
          </div>
        )}

        <Accordion type="single" collapsible className="w-full">
          {shownVehicles.map((vehicle) => {
            const listingLabel = vehicleListingLabel(vehicle);
            return (
            <AccordionItem key={vehicle.id} value={vehicle.id} className="border-b last:border-b-0">
              <AccordionTrigger className="text-sm hover:no-underline py-3 min-h-[44px]">
                <div className="flex items-center gap-2 text-left min-w-0 flex-wrap">
                  {vehicle.ready ? (
                    <CheckCircle2 className="h-4 w-4 text-success flex-shrink-0" aria-label="Ready" />
                  ) : (
                    <XCircle className="h-4 w-4 text-destructive flex-shrink-0" aria-label="Not ready" />
                  )}
                  <span className={cn('font-medium', vehicle.ready ? 'text-foreground' : 'text-muted-foreground')}>
                    {vehicle.label}
                  </span>
                  {listingLabel && (
                    <Badge variant="outline" className="text-xs h-5 font-medium">{listingLabel}</Badge>
                  )}
                </div>
              </AccordionTrigger>
              <AccordionContent className="pb-3">
                <div className="pl-6 space-y-2">
                  {vehicle.checks &&
                    Object.entries(vehicle.checks).map(([checkKey, ok]) => (
                      <div key={checkKey} className="flex items-center gap-2 text-xs">
                        {ok ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" aria-label="Done" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-destructive shrink-0" aria-label="Not done" />
                        )}
                        <span className={ok ? 'text-foreground' : 'text-muted-foreground'}>
                          {VEHICLE_CHECK_LABELS[checkKey] ?? checkKey}
                        </span>
                      </div>
                    ))}
                  {vehicle.suggestions &&
                    Object.entries(vehicle.suggestions).map(([sKey, ok]) => (
                      <div key={sKey} className="flex items-center gap-2 text-xs">
                        {ok ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" aria-label="Done" />
                        ) : (
                          <AlertCircle className="h-3.5 w-3.5 text-warning shrink-0" aria-label="Suggested" />
                        )}
                        <span className="text-muted-foreground">
                          {VEHICLE_SUGGESTION_LABELS[sKey] ?? sKey}
                        </span>
                        <Badge variant="outline" className="text-xs h-5 px-1.5 font-medium">Recommended</Badge>
                      </div>
                    ))}
                  {vehicle.checks && vehicle.checks.hero_photo_set === false && (
                    <p className="text-xs text-muted-foreground">
                      Add one hero photo to publish this vehicle. A front 3/4 (45°) angle shot performs best.
                    </p>
                  )}

                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-10 md:h-7 px-2 text-xs w-fit"
                    onClick={() => handleNavigate(`/dashboard/fleet?vehicle=${vehicle.id}`)}
                  >
                    Open vehicle
                    <ChevronRight className="h-3.5 w-3.5 ml-1" aria-hidden="true" />
                  </Button>
                </div>
              </AccordionContent>
            </AccordionItem>
            );
          })}
          {vehicles.length === 0 && (
            <div className="text-sm text-muted-foreground py-4">No vehicles found. Add vehicles in Fleet to publish them.</div>
          )}
        </Accordion>
      </Card>
    </div>
  );
};

export default MarketplaceSection;
