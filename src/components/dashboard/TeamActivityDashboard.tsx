import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { SettingsSection } from '@/components/dashboard/settings/SettingsSection';
import { useTeamActivity } from '@/hooks/useTeamActivity';
import { activityCategory, activityDetail, activityLabel, type ActivityCategory } from '@/lib/teamHubLabels';
import { formatDistanceToNow } from 'date-fns';
import { RefreshCw } from 'lucide-react';
import { cn, formatCurrency } from '@/lib/utils';

// Rows shown at first, and added by each "Show more" (the list grows with the page; it used to sit in
// a fixed 400 px scroll box that cut the last row in half).
const PAGE_SIZE = 25;

const ROW = 'flex items-start gap-3 px-4 py-3 sm:px-5';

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
// says. No chip and no icon: the sentence carries it, and the time sits in its own column.
const ActivityItem = ({ activity }: ActivityItemProps) => {
  const label = activityLabel(activity.activity_type);
  const initials = activity.user_name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || 'U';
  const description = activityDetail(activity.metadata, (amount) => formatCurrency(amount));

  return (
    <li className={ROW}>
      <Avatar className="h-8 w-8 flex-shrink-0">
        <AvatarImage src={activity.user_avatar || undefined} alt="" />
        <AvatarFallback className="bg-muted text-xs text-muted-foreground">
          {initials}
        </AvatarFallback>
      </Avatar>

      <div className="flex-1 min-w-0">
        <p className="text-sm break-words">
          <span className="font-medium text-foreground">{activity.user_name}</span>
          <span className="text-muted-foreground" aria-hidden="true"> · </span>
          <span className="text-foreground">{label}</span>
        </p>
        {description && (
          <p className="mt-0.5 text-sm text-muted-foreground break-words">{description}</p>
        )}
      </div>

      <time
        dateTime={activity.created_at}
        className="shrink-0 pt-0.5 text-xs text-muted-foreground tabular-nums"
      >
        {formatDistanceToNow(new Date(activity.created_at), { addSuffix: true })}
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

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'logins', label: 'Logins' },
  { key: 'bookings', label: 'Bookings' },
  { key: 'payments', label: 'Payments' },
  { key: 'team', label: 'Team' },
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
  const [activeTab, setActiveTab] = useState<TabKey>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const { activities, loading, error, refresh } = useTeamActivity({ limit: 100 });
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refresh();
    setTimeout(() => setIsRefreshing(false), 500);
  };

  // Every filter uses one rule (activityCategory).
  const inTab = (key: TabKey) =>
    key === 'all' ? activities : activities.filter(a => activityCategory(a.activity_type) === key);

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => {
        setActiveTab(value as TabKey);
        setVisibleCount(PAGE_SIZE);
      }}
    >
      <SettingsSection
        title="Team activity"
        description="What your team did, newest first. Updates as it happens."
        action={
          <Button
            variant="outline"
            size="sm"
            className="min-h-[40px] md:min-h-0"
            onClick={handleRefresh}
            disabled={isRefreshing}
          >
            <RefreshCw className={cn("h-4 w-4 mr-2", isRefreshing && "animate-spin")} aria-hidden="true" />
            Refresh
          </Button>
        }
      >
        <div className="px-4 py-3 sm:px-5">
          <TabsList
            aria-label="Filter activity"
            className="flex h-auto w-full justify-start overflow-x-auto scrollbar-hide sm:inline-flex sm:w-auto"
          >
            {TABS.map(({ key, label }) => (
              <TabsTrigger key={key} value={key} className="shrink-0 min-h-[40px] md:min-h-0">
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {TABS.map(({ key }) => {
          const rows = inTab(key);
          const shown = rows.slice(0, visibleCount);
          return (
            <TabsContent key={key} value={key} className="mt-0">
              {loading ? (
                <div className="divide-y divide-border">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <ActivitySkeleton key={i} />
                  ))}
                </div>
              ) : error ? (
                <div role="alert" className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
                  <p className="text-sm">
                    Couldn't load team activity. <span className="text-muted-foreground">{error}</span>
                  </p>
                  <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isRefreshing}>
                    Retry
                  </Button>
                </div>
              ) : rows.length === 0 ? (
                <div className="px-4 py-12 text-center">
                  <p className="text-sm font-medium text-foreground">No {EMPTY_LABEL[key]} to show</p>
                  <p className="mt-1 text-sm text-muted-foreground">New activity appears here as it happens.</p>
                </div>
              ) : (
                <>
                  <ul className="divide-y divide-border">
                    {shown.map((activity) => (
                      <ActivityItem key={activity.id} activity={activity} />
                    ))}
                  </ul>
                  {rows.length > shown.length && (
                    <div className="border-t border-border px-4 py-3 text-center">
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-[40px] md:min-h-0"
                        onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                      >
                        Show {Math.min(PAGE_SIZE, rows.length - shown.length)} more
                      </Button>
                    </div>
                  )}
                </>
              )}
            </TabsContent>
          );
        })}
      </SettingsSection>
    </Tabs>
  );
};
