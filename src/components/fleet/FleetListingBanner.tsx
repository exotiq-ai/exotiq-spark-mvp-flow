import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Store, ExternalLink, Copy, Check, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useTeam } from '@/contexts/TeamContext';
import { useMarketplaceReadiness, useMarketplaceFeeStatus } from '@/hooks/useMarketplaceReadiness';
import { renterStorefrontUrl, renterStorefrontDisplayUrl } from '@/lib/renterApp';
import { PermissionGuard } from '@/components/common/PermissionGuard';
import { describeError } from '@/lib/describeError';
import { listingBannerVisible } from '@/lib/fleetListingBanner';

interface FleetListingBannerProps {
  /** Called after vehicles are published so the fleet list refreshes. */
  onPublished?: () => void;
  /** Ready-but-unpublished cars when the person hid this summary; undefined if they never did. */
  hiddenAtPublishable?: number;
  /** Hides the summary, recording how many ready cars were waiting (see listingBannerVisible). */
  onHide?: (publishable: number) => void;
}

/**
 * Shows the live truth about how many cars renters can actually see, with the
 * storefront address and a one-click way to publish everything that's ready.
 */
export const FleetListingBanner = ({ onPublished, hiddenAtPublishable, onHide }: FleetListingBannerProps) => {
  const { currentTeam } = useTeam();
  const { data: readiness, refetch } = useMarketplaceReadiness(currentTeam?.id);
  const { data: feeRow } = useMarketplaceFeeStatus(currentTeam?.id);
  const [publishing, setPublishing] = useState(false);
  const [copied, setCopied] = useState(false);

  const isLive = feeRow?.marketplace_visible === true;
  if (!isLive || !readiness) return null;

  const vehicles = readiness.vehicles || [];
  const published = vehicles.filter((v) => v.ready && v.marketplace_visible).length;
  const eligible = vehicles.filter((v) => v.ready).length;
  const total = vehicles.length;
  const publishable = eligible - published;
  if (!listingBannerVisible(hiddenAtPublishable, publishable)) return null;

  const slug = feeRow?.slug ?? null;
  const url = renterStorefrontUrl(slug);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy the link');
    }
  };

  const handlePublishAll = async () => {
    if (!currentTeam?.id) return;
    setPublishing(true);
    try {
      const { data, error } = await supabase.rpc('publish_eligible_team_vehicles', {
        _team_id: currentTeam.id,
      });
      if (error) throw error;
      const count = Number(data ?? 0);
      toast.success(
        count > 0
          ? `${count} ${count === 1 ? 'car is' : 'cars are'} now on your booking site`
          : 'Nothing new to publish right now',
      );
      await refetch();
      onPublished?.();
    } catch (err) {
      toast.error(describeError(err, 'Could not publish your cars'));
    } finally {
      setPublishing(false);
    }
  };

  return (
    <Card variant="flat" className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <Store className="mt-0.5 h-5 w-5 text-muted-foreground flex-shrink-0" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-semibold text-foreground">
                {published} of {total} {total === 1 ? 'car' : 'cars'} on your booking site
              </p>
              {published === 0 && (
                <Badge variant="outline" className="border-warning/50 bg-warning/10 text-warning-text">
                  Nothing visible to renters
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
              <span className="truncate">{renterStorefrontDisplayUrl(slug)}</span>
              <Button variant="ghost" size="sm" className="h-10 lg:h-6 px-2" onClick={handleCopy}>
                {copied ? <Check className="h-3 w-3 mr-1" /> : <Copy className="h-3 w-3 mr-1" />}
                {copied ? 'Copied' : 'Copy link'}
              </Button>
            </div>
            {publishable > 0 && (
              <p className="text-xs text-muted-foreground">
                {publishable} ready {publishable === 1 ? 'car is' : 'cars are'} not published yet.
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <Button variant="outline" size="sm" className="h-10 lg:h-9" onClick={() => window.open(url, '_blank', 'noopener')}>
            <ExternalLink className="h-4 w-4 mr-2" />
            View site
          </Button>
          {publishable > 0 && (
            <PermissionGuard minRole="manager">
              <Button size="sm" variant="outline" className="h-10 lg:h-9" onClick={handlePublishAll} disabled={publishing}>
                {publishing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                Publish all ready
              </Button>
            </PermissionGuard>
          )}
          {onHide && (
            // Hidden until more ready cars are waiting; the site stays one click away in Fleet's ⋯ menu.
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 lg:h-9 lg:w-9 text-muted-foreground"
              aria-label="Hide the booking site summary"
              title="Hide. It comes back when more cars are ready to publish."
              onClick={() => onHide(publishable)}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
};
