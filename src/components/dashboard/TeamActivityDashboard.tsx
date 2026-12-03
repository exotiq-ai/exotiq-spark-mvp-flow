import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { SettingsSection } from '@/components/dashboard/settings/SettingsSection';
import { FilterChips } from '@/components/dashboard/settings/FilterChips';
import { useTeamActivity } from '@/hooks/useTeamActivity';
import {
  activityBookingId,
  activityCategory,
  activityDetailParts,
  activityLabel,
  activitySystemText,
  latestWindowNote,
  type ActivityCategory,
} from '@/lib/teamHubLabels';
import { feedTime } from '@/lib/teamDateTime';
import { moduleIdToPath } from '@/lib/moduleRoutes';
import { Globe, RefreshCw } from 'lucide-react';
import { cn, formatCurrency } from '@/lib/utils';

// Rows shown at first, and added by each "Show more" (the list grows with the page; it used to sit in
// a fixed 400 px scroll box that cut the last row in half).
const PAGE_SIZE = 25;
// The newest events are loaded and filtered in the browser; a filter says so when the list is full.
const LOAD_LIMIT = 100;

const ROW = 'flex items-start gap-3 py-3';

interface ActivityItemProps {
  activity: {
    id: string;
    user_id: string;
    activity_type: string;
    entity_type: string | null;
    entity_id: string | null;
    metadata: Record<string, unknown>;
    created_at: string;
    user_name?: string;
    user_email?: string;
    user_avatar?: string;
  };
}

// One flat row: who, what they did, and what it was about (booking, car, customer, amount) where the record
// says. No chip and no icon: the sentence carries it. The booking reference opens that booking. From `sm` up
// the time has its own column; on a phone it ends the detail line, so a row is two lines, not four.
const ActivityItem = ({ activity }: ActivityItemProps) => {
  const label = activityLabel(activity.activity_type);
  // A renter's request from the booking site: nobody on the team did it, so no name and no photo (the log
  // files it under the owner's id). The sentence stands alone, as on Home.
  const isSystem = activitySystemText(activity.activity_type) !== null;
  // No photo: the person's initials (the image only draws when there is one).
  const initials = activity.user_name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || 'U';
  const detail = activityDetailParts(activity.metadata, (amount) => formatCurrency(amount));
  const bookingId = activityBookingId(activity);
  const when = feedTime(activity.created_at);

  return (
    <li className={ROW}>
      {isSystem ? (
        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-muted" aria-hidden="true">
          <Globe className="h-4 w-4 text-muted-foreground" />
        </span>
      ) : (
        <Avatar className="h-8 w-8 flex-shrink-0">
          <AvatarImage src={activity.user_avatar || undefined} alt="" />
          <AvatarFallback className="bg-muted text-xs text-muted-foreground">
            {initials}
          </AvatarFallback>
        </Avatar>
      )}

      <div className="flex-1 min-w-0">
        {/* The separator is tied to the label's first word (no-break space), so it never ends a line. */}
        <p className="text-sm break-words">
          {!isSystem && (
            <>
              <span className="font-medium text-foreground">{activity.user_name}</span>{' '}
              <span className="text-muted-foreground" aria-hidden="true">·&nbsp;</span>
            </>
          )}
          <span className="text-foreground">{label}</span>
        </p>
        <p className="mt-0.5 text-sm text-muted-foreground break-words">
          {detail.booking &&
            (bookingId ? (
              // Inline link: the vertical padding widens the tap area to 40 px without moving the line.
              <Link
                to={moduleIdToPath('book', { bookingId })}
                className="py-3 text-primary-text underline-offset-2 hover:underline lg:py-0"
              >
                {detail.booking}
              </Link>
            ) : (
              detail.booking
            ))}
          {detail.booking && detail.rest && ' · '}
          {detail.rest}
          <time dateTime={activity.created_at} title={when.title} className="tabular-nums sm:hidden">
            {(detail.booking || detail.rest) && ' · '}
            {when.text}
          </time>
        </p>
      </div>

      <time
        dateTime={activity.created_at}
        title={when.title}
        className="hidden shrink-0 pt-0.5 text-xs text-muted-foreground tabular-nums sm:block"
      >
        {when.text}
      </time>
    </li>
  );
};

const ActivitySkeleton = () => (
  <div className={ROW}>
    <Skeleton className="h-8 w-8 rounded-full" />
    <div className="flex-1 space-y-2">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-3 w-24" />
    </div>
  </div>
);

type TabKey = 'all' | Exclude<ActivityCategory, 'other'>;

const FILTERS: Array<{ value: TabKey; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'logins', label: 'Logins' },
  { value: 'bookings', label: 'Bookings' },
  { value: 'payments', label: 'Payments' },
  { value: 'team', label: 'Team' },
];

const EMPTY_LABEL: Record<TabKey, string> = {
  all: 'activity',
  logins: 'logins',
  bookings: 'booking activity',
  payments: 'payments',
  team: 'team changes',
};

// There is no row of "today" figures above the feed. They were counted from the newest 100 rows only (so a busy
// day undercounted), "Logins Today" used a different rule from the Logins filter, and on a quiet day it was four
// zeros. The filters below say the same thing with the rows themselves.
export const TeamActivityDashboard = () => {
  const [filter, setFilter] = useState<TabKey>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const { activities, loading, error, refresh } = useTeamActivity({ limit: LOAD_LIMIT });
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refresh();
    setTimeout(() => setIsRefreshing(false), 500);
  };

  // Every filter uses one rule (activityCategory).
  const rows = filter === 'all' ? activities : activities.filter(a => activityCategory(a.activity_type) === filter);
  const shown = rows.slice(0, visibleCount);
  // A filter only sees the rows that were loaded: when the list is full, "none" means "none among the latest".
  const windowNote = latestWindowNote({
    loaded: activities.length,
    limit: LOAD_LIMIT,
    narrowed: filter !== 'all',
    noun: 'events',
  });

  return (
    <SettingsSection
      title="Team activity"
      description="What your team did, and requests from your booking site, newest first. Updates as it happens."
      action={
        <Button
          variant="outline"
          size="sm"
          className="min-h-[40px] lg:min-h-0"
          onClick={handleRefresh}
          disabled={isRefreshing}
        >
          <RefreshCw className={cn("h-4 w-4 mr-2", isRefreshing && "animate-spin")} aria-hidden="true" />
          Refresh
        </Button>
      }
    >
      {/* The same chips as Directory and Marketplace; they wrap on a phone, so no filter is off-screen. */}
      <FilterChips
        label="Filter activity"
        className="py-3"
        options={FILTERS}
        value={filter}
        onChange={(value) => {
          setFilter(value);
          setVisibleCount(PAGE_SIZE);
        }}
      />

      {loading ? (
        <div className="divide-y divide-border">
          {Array.from({ length: 6 }).map((_, i) => (
            <ActivitySkeleton key={i} />
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <p className="text-sm">
            Couldn't load team activity. <span className="text-muted-foreground">{error}</span>
          </p>
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isRefreshing}>
            Retry
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-sm font-medium text-foreground">
            {windowNote ? `No ${EMPTY_LABEL[filter]} in the latest ${LOAD_LIMIT} events` : `No ${EMPTY_LABEL[filter]} to show`}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {windowNote ? 'Older events are not searched here.' : 'New activity appears here as it happens.'}
          </p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-border">
            {shown.map((activity) => (
              <ActivityItem key={activity.id} activity={activity} />
            ))}
          </ul>
          {rows.length > shown.length ? (
            <div className="py-3 text-center">
              <Button
                variant="outline"
                size="sm"
                className="min-h-[40px] lg:min-h-0"
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
              >
                Show {Math.min(PAGE_SIZE, rows.length - shown.length)} more
              </Button>
            </div>
          ) : (
            windowNote && <p className="py-3 text-center text-xs text-muted-foreground">{windowNote}</p>
          )}
        </>
      )}
    </SettingsSection>
  );
};
