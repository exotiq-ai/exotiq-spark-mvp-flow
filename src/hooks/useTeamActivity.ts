import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useTeam } from '@/contexts/TeamContext';
import { describeError } from '@/lib/describeError';
import { ACTIVITY_TYPES } from '@/lib/teamHubLabels';

export interface ActivityLog {
  id: string;
  user_id: string;
  activity_type: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
  // Joined data
  user_name?: string;
  user_email?: string;
  user_avatar?: string;
}

interface UseTeamActivityOptions {
  limit?: number;
  activityTypes?: string[];
}

export const useTeamActivity = (options: UseTeamActivityOptions = {}) => {
  const { limit = 50, activityTypes } = options;
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  // A failed load is reported, so the feed can say "couldn't load" instead of "nothing to show".
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();
  const { currentTeam } = useTeam();

  const fetchActivities = useCallback(async () => {
    if (!user || !currentTeam?.id) return;
    
    try {
      // Scope strictly by the team the activity belongs to. Filtering by team
      // member user_ids leaked activity from other tenants for users who
      // belong to more than one team (e.g. support access sessions).
      let query = supabase
        .from('user_activity_log')
        .select('*')
        .eq('team_id', currentTeam.id)
        .order('created_at', { ascending: false })
        .limit(limit);


      if (activityTypes && activityTypes.length > 0) {
        query = query.in('activity_type', activityTypes);
      }

      const { data, error } = await query;

      if (error) throw error;

      // Fetch user profiles for the activities
      if (data && data.length > 0) {
        const userIds = [...new Set(data.map(a => a.user_id))];
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, full_name, email, avatar_url')
          .in('id', userIds);

        const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);
        
        const enrichedActivities = data.map(activity => ({
          ...activity,
          metadata: activity.metadata as Record<string, unknown>,
          user_name: profileMap.get(activity.user_id)?.full_name || 'Unknown User',
          user_email: profileMap.get(activity.user_id)?.email || '',
          user_avatar: profileMap.get(activity.user_id)?.avatar_url || null,
        }));

        setActivities(enrichedActivities);
      } else {
        setActivities([]);
      }
      setError(null);
    } catch (error) {
      console.error('Error fetching activities:', error);
      setError(describeError(error));
    } finally {
      setLoading(false);
    }
  }, [user, currentTeam?.id, limit, activityTypes]);

  useEffect(() => {
    if (!currentTeam?.id) return;

    fetchActivities();

    // Subscribe to realtime updates — scoped to this team only.
    const channel = supabase
      .channel(`activity-updates-${currentTeam.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'user_activity_log',
          filter: `team_id=eq.${currentTeam.id}`,
        },
        () => {
          fetchActivities();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchActivities, currentTeam?.id]);

  const logActivity = useCallback(async (
    activityType: string,
    entityType?: string,
    entityId?: string,
    metadata?: Record<string, unknown>
  ) => {
    if (!user || !currentTeam?.id) return;

    try {
      await supabase.from('user_activity_log').insert([{
        user_id: user.id,
        team_id: currentTeam.id,
        activity_type: activityType,
        entity_type: entityType || null,
        entity_id: entityId || null,
        metadata: (metadata || {}) as unknown as null,
      }]);
    } catch (error) {
      console.error('Error logging activity:', error);
    }
  }, [user, currentTeam?.id]);


  return {
    activities,
    loading,
    error,
    refresh: fetchActivities,
    logActivity,
  };
};

// Activity type icons and labels (the table lives in src/lib/teamHubLabels.ts, with its tests).
export const activityConfig = ACTIVITY_TYPES;
