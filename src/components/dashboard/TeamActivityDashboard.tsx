import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { useTeamActivity, activityConfig } from '@/hooks/useTeamActivity';
import { activityCategory, activityDetail, activityLabel, type ActivityCategory } from '@/lib/teamHubLabels';
import { formatDistanceToNow } from 'date-fns';
import {
  Activity,
  Calendar,
  DollarSign,
  Users,
  Shield,
  LogIn,
  LogOut,
  Car,
  UserPlus,
  Settings,
  MessageSquare,
  MessageCircle,
  CalendarPlus,
  CalendarX,
  RefreshCw,
  User,
  TrendingUp
} from 'lucide-react';
import { cn, formatCurrency } from '@/lib/utils';

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  LogIn,
  LogOut,
  CalendarPlus,
  Calendar,
  CalendarX,
  DollarSign,
  Car,
  UserPlus,
  User,
  Shield,
  Settings,
  MessageSquare,
  MessageCircle,
};

// Rows shown at first, and added by each "Show more" (the list grows with the page; it used to sit in
// a fixed 400 px scroll box that cut the last row in half).
const PAGE_SIZE = 25;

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

const ActivityItem = ({ activity }: ActivityItemProps) => {
  const config = activityConfig[activity.activity_type];
  const label = activityLabel(activity.activity_type);
  const IconComponent = (config && iconMap[config.icon]) || Activity;
  const initials = activity.user_name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || 'U';
  const description = activityDetail(activity.metadata, (amount) => formatCurrency(amount));

  return (
    <li className="flex items-start gap-3 py-3 px-2">
      <Avatar className="h-8 w-8 flex-shrink-0">
        <AvatarImage src={activity.user_avatar || undefined} alt="" />
        <AvatarFallback className="text-xs bg-primary/10">
          {initials}
        </AvatarFallback>
      </Avatar>
      
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
          <span className="font-medium text-sm truncate">{activity.user_name}</span>
          <Badge variant="outline" className={cn("text-xs px-1.5 py-0", config?.color ?? 'text-muted-foreground')}>
            <IconComponent className="h-3 w-3 mr-1 shrink-0" aria-hidden="true" />
            {label}
          </Badge>
          {description && (
            <span className="text-sm text-muted-foreground break-words min-w-0">{description}</span>
          )}
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          {formatDistanceToNow(new Date(activity.created_at), { addSuffix: true })}
        </p>
      </div>
    </li>
  );
};

const ActivitySkeleton = () => (
  <div className="flex items-start gap-3 py-3 px-2">
    <Skeleton className="h-8 w-8 rounded-full" />
    <div className="flex-1 space-y-2">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-3 w-24" />
    </div>
  </div>
);

interface StatCardProps {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
}

// Not interactive, so nothing moves on hover.
const StatCard = ({ label, value, icon: Icon, color }: StatCardProps) => (
  <div className="p-4 rounded-xl bg-muted/50 border border-border/50">
    <div className="flex items-center gap-3">
      <div className={cn("p-2 rounded-lg shrink-0", color)}>
        <Icon className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-bold tabular-nums">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  </div>
);

type TabKey = 'all' | Exclude<ActivityCategory, 'other'>;

const TABS: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'all', label: 'All', icon: TrendingUp },
  { key: 'logins', label: 'Logins', icon: LogIn },
  { key: 'bookings', label: 'Bookings', icon: Calendar },
  { key: 'payments', label: 'Payments', icon: DollarSign },
  { key: 'team', label: 'Team', icon: Shield },
];

const EMPTY_LABEL: Record<TabKey, string> = {
  all: 'activity',
  logins: 'logins',
  bookings: 'booking activity',
  payments: 'payments',
  team: 'team changes',
};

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

  // The tabs and the "today" counts share one rule (activityCategory).
  const inTab = (key: TabKey) =>
    key === 'all' ? activities : activities.filter(a => activityCategory(a.activity_type) === key);

  // Calculate stats
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayActivities = activities.filter(a => new Date(a.created_at) >= today);
  const todayLogins = todayActivities.filter(a => a.activity_type === 'login').length;
  const todayBookings = todayActivities.filter(a => activityCategory(a.activity_type) === 'bookings').length;
  const todayPayments = todayActivities.filter(a => activityCategory(a.activity_type) === 'payments').length;

  return (
    <Card className="border-border/50">
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Activity className="h-5 w-5 text-muted-foreground shrink-0" aria-hidden="true" />
              Team Activity
            </CardTitle>
            <CardDescription>What your team did, newest first. Updates as it happens.</CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0 self-start min-h-[40px] md:min-h-0 sm:self-auto"
            onClick={handleRefresh}
            disabled={isRefreshing}
          >
            <RefreshCw className={cn("h-4 w-4 mr-2", isRefreshing && "animate-spin")} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard
            label="Logins Today"
            value={todayLogins}
            icon={LogIn}
            color="bg-success/10 text-success"
          />
          <StatCard
            label="Bookings Today"
            value={todayBookings}
            icon={Calendar}
            color="bg-primary/10 text-primary"
          />
          <StatCard
            label="Payments Today"
            value={todayPayments}
            icon={DollarSign}
            color="bg-warning/10 text-warning-tinted"
          />
          <StatCard
            label="Active Users"
            value={new Set(todayActivities.map(a => a.user_id)).size}
            icon={Users}
            color="bg-accent/10 text-accent"
          />
        </div>

        {/* Activity Tabs */}
        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            setActiveTab(value as TabKey);
            setVisibleCount(PAGE_SIZE);
          }}
        >
          <TabsList className="flex h-auto w-full justify-start overflow-x-auto scrollbar-hide">
            {TABS.map(({ key, label, icon: Icon }) => (
              <TabsTrigger key={key} value={key} className="shrink-0 gap-1.5 min-h-[40px] md:min-h-0">
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {label}
              </TabsTrigger>
            ))}
          </TabsList>

          {TABS.map(({ key }) => {
            const rows = inTab(key);
            const shown = rows.slice(0, visibleCount);
            return (
              <TabsContent key={key} value={key} className="mt-4">
                {loading ? (
                  <div className="space-y-2">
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
                  <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                    <Activity className="h-10 w-10 mb-3 opacity-50" aria-hidden="true" />
                    <p>No {EMPTY_LABEL[key]} to show</p>
                    <p className="text-sm">New activity appears here as it happens.</p>
                  </div>
                ) : (
                  <>
                    <ul className="divide-y divide-border/30">
                      {shown.map((activity) => (
                        <ActivityItem key={activity.id} activity={activity} />
                      ))}
                    </ul>
                    {rows.length > shown.length && (
                      <div className="pt-3 text-center">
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
        </Tabs>
      </CardContent>
    </Card>
  );
};
