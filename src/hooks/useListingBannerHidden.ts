import { useEffect } from 'react';
import { toast } from 'sonner';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import type { MarketplaceReadinessData } from '@/hooks/useMarketplaceReadiness';
import {
  LISTING_BANNER_HIDDEN_KEY,
  readyUnpublishedCount,
  settledListingBannerHiddenAt,
} from '@/lib/fleetListingBanner';

/**
 * Whether Fleet's booking-site summary is hidden, per team and remembered on this device: the number of ready
 * cars that were waiting when it was hidden (see listingBannerVisible), or undefined when it is shown.
 * While hidden, the number follows the live count down, so the summary returns when something new is waiting;
 * once it is back, the number is cleared (settledListingBannerHiddenAt). Hiding says where the summary went and
 * offers Undo.
 */
export function useListingBannerHidden(teamId: string | undefined, readiness: MarketplaceReadinessData | undefined) {
  const [hiddenByTeam, setHiddenByTeam] = useLocalStorage<Record<string, number>>(LISTING_BANNER_HIDDEN_KEY, {});
  const hiddenAt = teamId ? hiddenByTeam[teamId] : undefined;

  // The live count, only from this team's readiness (never another team's while a switch loads).
  const livePublishable =
    readiness && (!readiness.team_id || readiness.team_id === teamId)
      ? readyUnpublishedCount(readiness.vehicles || [])
      : undefined;

  useEffect(() => {
    if (!teamId || hiddenAt === undefined || livePublishable === undefined) return;
    const next = settledListingBannerHiddenAt(hiddenAt, livePublishable);
    if (next === hiddenAt) return;
    setHiddenByTeam((prev) => {
      const updated = { ...prev };
      if (next === undefined) delete updated[teamId];
      else updated[teamId] = next;
      return updated;
    });
  }, [teamId, hiddenAt, livePublishable, setHiddenByTeam]);

  const show = () => {
    if (!teamId) return;
    setHiddenByTeam((prev) => {
      const next = { ...prev };
      delete next[teamId];
      return next;
    });
  };
  const hide = (publishable: number) => {
    if (!teamId) return;
    setHiddenByTeam((prev) => ({ ...prev, [teamId]: publishable }));
    // The way back is Fleet's ⋯ menu ("Show booking site summary"), at every width while the site is live.
    toast('Booking site summary hidden. Show it again from ⋯', { action: { label: 'Undo', onClick: show } });
  };

  return { hiddenAt, hide, show };
}
