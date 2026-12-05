-- Keeps every listed demo team fresh with pg_cron (owner's go; the migration session runs it):
--   * a full reset every night at 10:00 UTC (03:00 in Phoenix, 05:00 in New York): today's pickups, returns and the
--     five red flags are planted again, and the marketplace request never ages into rent-payment-scheduler's 72-hour
--     cancellation and its emails;
--   * a tick every 30 minutes: rentals due out are picked up, rentals due back are returned (except the planted late
--     return), today's prep tasks are closed, so "today" stays true all day.
-- Both read the teams from public.demo_reset_teams; no team id here. Both are logged for undo.
--   psql -f supabase/snippets/schedule_demo_team_reset.sql
-- To stop: select cron.unschedule('demo-team-reset-nightly'); select cron.unschedule('demo-team-tick');
\set ON_ERROR_STOP on

select cron.schedule('demo-team-reset-nightly', '0 10 * * *',
  $$select public.reset_demo_team(team_id) from public.demo_reset_teams where enabled$$);

select cron.schedule('demo-team-tick', '*/30 * * * *',
  $$select public.tick_demo_team(team_id) from public.demo_reset_teams where enabled$$);

select jobname, schedule, active from cron.job where jobname in ('demo-team-reset-nightly', 'demo-team-tick');
