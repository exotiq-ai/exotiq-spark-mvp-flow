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
import { SettingsBlock, SettingsSection, SettingsNotice } from './SettingsSection';
import { FilterChips } from './FilterChips';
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
  CheckCircle2,
  Circle,
  AlertCircle,
  Loader2,
  ChevronRight,
  ExternalLink,
  Copy,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { renterStorefrontUrl, renterStorefrontDisplayUrl } from '@/lib/renterApp';
import { describeError } from '@/lib/describeError';
import {
  PLATFORM_FEE_CHECK,
  goLiveChecklist,
  orderVehiclesForReadiness,
  READINESS_PAGE_SIZE,
  vehicleListingBadge,
  vehicleNeedsSummary,
} from '@/lib/marketplaceReadinessDisplay';
import { formatTeamDateTime } from '@/lib/teamDateTime';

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

// Rows sit on the page surface: no horizontal padding, so their text lines up with the section title.
const ROW = '';

/** Done is a green tick; not done yet is an empty ring, not a red cross: it is a to-do, not an error. */
const CheckMark = ({ ok, size = 'md', doneLabel = 'Done', todoLabel = 'Not done' }: {
  ok: boolean;
  size?: 'sm' | 'md';
  doneLabel?: string;
  todoLabel?: string;
}) => {
  const box = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';
  return ok ? (
    <CheckCircle2 className={cn(box, 'shrink-0 text-success')} aria-label={doneLabel} />
  ) : (
    <Circle className={cn(box, 'shrink-0 text-muted-foreground/60')} aria-label={todoLabel} />
  );
};

export const MarketplaceSection = () => {
  const { currentTeam } = useTeam();
  const { isOwnerOrAdmin } = useUserRole();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [requesting, setRequesting] = useState(false);
  // A finished checklist folds to its "10/10 complete" line and nothing else (no bar, no leftover row); the
  // vehicle list opens on what still needs work.
  const [showFinishedChecklist, setShowFinishedChecklist] = useState(false);
  const [vehicleFilter, setVehicleFilter] = useState<'not_ready' | 'all' | null>(null);
  const [visibleVehicleCount, setVisibleVehicleCount] = useState(READINESS_PAGE_SIZE);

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
      <SettingsNotice>
        <div className="text-sm text-muted-foreground">
          Only team owners or admins can view marketplace settings.
        </div>
      </SettingsNotice>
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
      <SettingsNotice className="border-destructive/40">
        <div role="alert" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-sm text-destructive-text">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>Couldn't load marketplace readiness. {describeError(error, '')}</span>
          </div>
          <Button variant="outline" size="sm" className="shrink-0 self-start" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      </SettingsNotice>
    );
  }

  const isLive = feeRow?.marketplace_visible && feeRow?.marketplace_request_status === 'approved';
  const isRequested = feeRow?.marketplace_request_status === 'requested';
  const isRejected = feeRow?.marketplace_request_status === 'rejected';
  const isReady = data.real_ready ?? data.ready;
  const feeConfirmed = !!feeRow?.platform_fee_confirmed_at;
  // The platform fee is a line of the checklist and of its count, not a row left over underneath it.
  const checklist = goLiveChecklist(data.team_checks, feeConfirmed);
  const checklistDone = checklist.done;
  const checklistOpen = !checklistDone || showFinishedChecklist;

  const vehicles = orderVehiclesForReadiness(data.vehicles ?? []);
  const notReadyVehicles = vehicles.filter((vehicle) => !vehicle.ready);
  const activeVehicleFilter = notReadyVehicles.length === 0 ? 'all' : vehicleFilter ?? 'not_ready';
  const filteredVehicles = activeVehicleFilter === 'not_ready' ? notReadyVehicles : vehicles;
  const shownVehicles = filteredVehicles.slice(0, visibleVehicleCount);

  const storefront = feeRow?.slug && isLive ? feeRow.slug : null;

  return (
    <div className="space-y-8">
      {/* Status header */}
      <SettingsSection
        title="Public marketplace"
        description={
          isLive
            ? 'Your team is visible on the public marketplace and can receive online bookings.'
            : isRequested
            ? 'Your team is under review. You will be notified once approved.'
            : isRejected
            ? `Your request was rejected: ${feeRow?.marketplace_rejection_reason || 'No reason provided'}. Address the feedback and request again.`
            : 'Complete the go-live checklist to request review and appear on the public marketplace.'
        }
        action={
          isLive ? (
            <Badge variant="success">Live</Badge>
          ) : isRequested ? (
            <Badge variant="neutral">Review pending</Badge>
          ) : isRejected ? (
            <Badge variant="outline" className="border-transparent bg-destructive/10 text-destructive-text">Rejected</Badge>
          ) : (
            <Badge variant="neutral">Not visible</Badge>
          )
        }
      >
        {storefront ? (
          <SettingsBlock className="flex flex-wrap items-center gap-2 py-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.open(renterStorefrontUrl(storefront), '_blank')}
            >
              <ExternalLink className="h-4 w-4 mr-2" aria-hidden="true" />
              Open public storefront
            </Button>
            <code className="text-xs text-muted-foreground select-all break-all">
              {renterStorefrontDisplayUrl(storefront)}
            </code>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(renterStorefrontUrl(storefront));
                  toast({ title: 'Storefront link copied' });
                } catch {
                  toast({ title: 'Could not copy the link', variant: 'destructive' });
                }
              }}
            >
              <Copy className="h-4 w-4 mr-2" aria-hidden="true" />
              Copy link
            </Button>
          </SettingsBlock>
        ) : null}
      </SettingsSection>

      {/* Go-live checklist */}
      <SettingsSection
        title="Go-live checklist"
        action={
          <>
            <span className="text-sm text-muted-foreground tabular-nums">
              {checklist.passing}/{checklist.total} complete
            </span>
            {checklistDone && (
              <Button
                variant="ghost"
                size="sm"
                className="h-10 lg:h-7 px-2 text-xs"
                aria-expanded={showFinishedChecklist}
                aria-controls="marketplace-go-live-checklist"
                onClick={() => setShowFinishedChecklist((open) => !open)}
              >
                {showFinishedChecklist ? 'Hide' : 'Show'}
              </Button>
            )}
          </>
        }
      >
        {/* Finished and live: the heading line is the whole section, with no surface under it. */}
        {checklistOpen || !isLive ? (
          <>
            {!checklistDone && (
              <div className={cn(ROW, 'py-3')}>
                <Progress value={checklist.progress} className="h-1.5 bg-muted" aria-label="Go-live checklist progress" />
              </div>
            )}

            {checklistOpen && (
              <div id="marketplace-go-live-checklist" className="divide-y divide-border">
                {checklist.items.map(({ key, ok }) => {
                  if (key === PLATFORM_FEE_CHECK) {
                    return (
                      <div key={key} className={cn(ROW, 'flex items-start gap-3 py-3')}>
                        <span className="mt-0.5">
                          <CheckMark ok={ok} />
                        </span>
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className={cn('text-sm font-medium', ok ? 'text-muted-foreground' : 'text-foreground')}>
                              Platform fee acknowledged
                            </span>
                            {feeRow?.platform_fee_percent != null && (
                              <span className="text-sm font-medium tabular-nums">
                                {Number(feeRow.platform_fee_percent).toFixed(2)}%
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Exotiq charges a platform fee on the rental subtotal for marketplace bookings. This is set by your account representative.
                          </p>
                          {!ok && (
                            <p className="text-xs text-warning-text">
                              Your platform fee has not been confirmed yet. Submit a review request once the rest of the checklist is complete.
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  }
                  const ctaPath = CTA_PATHS[key];
                  return (
                    <div key={key} className={cn(ROW, 'flex items-start gap-3 py-3')}>
                      <span className="mt-0.5">
                        <CheckMark ok={ok} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <span className={cn('text-sm font-medium', ok ? 'text-muted-foreground' : 'text-foreground')}>
                            {CHECK_LABELS[key] ?? key}
                          </span>
                          {!ok && ctaPath && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-10 lg:h-7 px-2 text-xs w-fit"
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

            {/* Request review */}
            {!isLive && (
              <SettingsBlock className="py-4">
                <Button
                  onClick={handleRequestReview}
                  disabled={requesting || isRequested}
                  className="w-full sm:w-auto"
                >
                  {requesting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" /> : null}
                  {isRequested ? 'Review requested' : isRejected ? 'Request review again' : 'Request marketplace review'}
                </Button>
                {isRequested && (
                  <p className="text-xs text-muted-foreground mt-2 tabular-nums">
                    Requested {formatTeamDateTime(feeRow?.marketplace_requested_at) || 'recently'}
                  </p>
                )}
              </SettingsBlock>
            )}
          </>
        ) : null}
      </SettingsSection>

      {/* Vehicle readiness */}
      <SettingsSection
        title="Vehicle readiness"
        description={
          <span className="tabular-nums">
            {data.ready_vehicle_count} of {vehicles.length} vehicles are ready to publish.
          </span>
        }
      >
        {vehicles.length > 0 && notReadyVehicles.length > 0 && (
          <FilterChips
            label="Vehicles to show"
            className={cn(ROW, 'py-3')}
            options={[
              { value: 'not_ready', label: 'Not ready', count: notReadyVehicles.length },
              { value: 'all', label: 'All', count: vehicles.length },
            ]}
            value={activeVehicleFilter}
            onChange={(value) => {
              setVehicleFilter(value === 'all' ? 'all' : 'not_ready');
              setVisibleVehicleCount(READINESS_PAGE_SIZE);
            }}
          />
        )}

        <Accordion type="single" collapsible className="w-full">
          {shownVehicles.map((vehicle) => {
            const badge = vehicleListingBadge(vehicle);
            // What is missing, on the row itself: the list reads without opening each vehicle.
            const needs = vehicle.ready ? null : vehicleNeedsSummary(vehicle.checks);
            return (
            <AccordionItem key={vehicle.id} value={vehicle.id} className={cn(ROW, 'border-b border-border last:border-b-0')}>
              {/* The trigger sits in the accordion's heading element: font-sans keeps the row in the body face, and
                  everything inside the button is a span (phrasing content). */}
              <AccordionTrigger className="font-sans text-sm hover:no-underline py-3 min-h-[44px]">
                {/* No ring or tick in front of the name (an empty ring read as a radio button): the name, a badge
                    on a ready vehicle, and on one that is not ready the line saying what it needs. Name, badge
                    and that line share one left edge, so a badge that wraps on a phone lines up under the name. */}
                <span className="block min-w-0 text-left">
                  <span className="flex items-center gap-x-2 gap-y-1 min-w-0 flex-wrap">
                    <span className="row-title text-foreground">
                      {vehicle.label}
                    </span>
                    {badge && (
                      <Badge variant={badge.variant} className="text-xs h-5 font-medium">{badge.label}</Badge>
                    )}
                  </span>
                  {needs && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{needs}</span>}
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-3">
                <div className="space-y-2">
                  {vehicle.checks &&
                    Object.entries(vehicle.checks).map(([checkKey, ok]) => (
                      <div key={checkKey} className="flex items-center gap-2 text-xs">
                        <CheckMark ok={!!ok} size="sm" />
                        <span className={ok ? 'text-muted-foreground' : 'text-foreground'}>
                          {VEHICLE_CHECK_LABELS[checkKey] ?? checkKey}
                        </span>
                      </div>
                    ))}
                  {vehicle.suggestions &&
                    Object.entries(vehicle.suggestions).map(([sKey, ok]) => (
                      <div key={sKey} className="flex items-center gap-2 text-xs">
                        <CheckMark ok={!!ok} size="sm" todoLabel="Suggested" />
                        <span className="text-muted-foreground">
                          {VEHICLE_SUGGESTION_LABELS[sKey] ?? sKey}
                        </span>
                        <Badge variant="neutral" className="text-xs h-5 px-1.5 font-medium">Recommended</Badge>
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
                    className="h-10 lg:h-7 px-2 text-xs w-fit"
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
          {filteredVehicles.length > shownVehicles.length && (
            <div className="py-3 text-center">
              <Button
                variant="outline"
                size="sm"
                className="min-h-[40px] lg:min-h-0"
                onClick={() => setVisibleVehicleCount((n) => n + READINESS_PAGE_SIZE)}
              >
                Show {Math.min(READINESS_PAGE_SIZE, filteredVehicles.length - shownVehicles.length)} more
              </Button>
            </div>
          )}
          {vehicles.length === 0 && (
            <div className={cn(ROW, 'text-sm text-muted-foreground py-4')}>No vehicles found. Add vehicles in Fleet to publish them.</div>
          )}
        </Accordion>
      </SettingsSection>
    </div>
  );
};

export default MarketplaceSection;
