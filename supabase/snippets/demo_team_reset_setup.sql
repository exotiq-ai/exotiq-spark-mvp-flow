-- Demo team reset, once per environment, after migration 20261203200000 (owner's go; the migration session runs it).
-- The team id is passed in, never written here:
--   psql -v team=<demo team uuid> -f supabase/snippets/demo_team_reset_setup.sql
--
-- 1. Lists the team (the reset refuses any team that is not listed and enabled), and the cars to take out of the demo.
-- 2. Runs the first reset and prints its summary. Keep the run_id: supabase/snippets/undo_demo_team_reset.sql puts
--    that run back (the log keeps 60 days).
-- 3. Runs the read-only state check (supabase/tests/demo_team_state.check.sql) afterwards.
\set ON_ERROR_STOP on

insert into public.demo_reset_teams (team_id) values (:'team')
on conflict (team_id) do update set enabled = true;

-- Cars to take out of the demo (optional): their row ids as a JSON array, passed in, never written here:
--   psql -v team=<uuid> -v archive_ids='["<car uuid>", "<car uuid>"]' -f supabase/snippets/demo_team_reset_setup.sql
-- The reset archives and retires them and removes their bookings and payments (logged; the undo puts them back).
\if :{?archive_ids}
update public.demo_reset_teams
   set settings = settings || jsonb_build_object('archive_vehicle_ids', (:'archive_ids')::jsonb)
 where team_id = :'team';
\endif

select jsonb_pretty(public.reset_demo_team(:'team'));

-- Settings, if the defaults are not right (all optional):
--   update public.demo_reset_teams
--      set settings = settings || '{"target_utilization": 0.62, "pickups_today": 3, "returns_today": 3, "marketplace_share": 0.10}'
--    where team_id = :'team';
-- To stop resetting the team:
--   update public.demo_reset_teams set enabled = false where team_id = :'team';
