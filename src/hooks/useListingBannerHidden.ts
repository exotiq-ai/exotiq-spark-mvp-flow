import { useEffect } from 'react';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import type { MarketplaceReadinessData } from '@/hooks/useMarketplaceReadiness';
import {
  LISTING_BANNER_HIDDEN_KEY,
  lowerListingBannerHiddenAt,
  readyUnpublishedCount,
} from '@/lib/fleetListingBanner';

/**
 * Whether Fleet's booking-site summary is hidden, per team and remembered on this device: the number of ready
 * cars that were waiting when it was hidden (see listingBannerVisible), or undefined when it is shown.
 * While hidden, the number follows the live count down (lowerListingBannerHiddenAt), so the summary returns
 * when something new is waiting.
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
    const next = lowerListingBannerHiddenAt(hiddenAt, livePublishable);
    if (next !== undefined && next !== hiddenAt) setHiddenByTeam((prev) => ({ ...prev, [teamId]: next }));
  }, [teamId, hiddenAt, livePublishable, setHiddenByTeam]);

  const hide = (publishable: number) => {
    if (teamId) setHiddenByTeam((prev) => ({ ...prev, [teamId]: publishable }));
  };
  const show = () => {
    if (!teamId) return;
    setHiddenByTeam((prev) => {
      const next = { ...prev };
      delete next[teamId];
      return next;
    });
  };

  return { hiddenAt, hide, show };
}
