-- Tests for 20261203200000_demo_team_reset.sql. Read-only: inspects the table, functions and grants; it does not
-- call reset_demo_team() or tick_demo_team().
--   psql ... -f supabase/tests/demo_team_reset.test.sql
do $$
declare
  f_reset oid := to_regprocedure('public.reset_demo_team(uuid, timestamptz)');
  f_tick oid := to_regprocedure('public.tick_demo_team(uuid, timestamptz)');
  f_add oid := to_regprocedure('public.demo_reset_add_booking(uuid, uuid, uuid, uuid, uuid, timestamptz, timestamptz, timestamptz, timestamptz, text, text)');
  f_log oid := to_regprocedure('public.demo_reset_log_rows(uuid, text, uuid[], text, boolean)');
  f_guard oid := to_regprocedure('public.demo_reset_caller_allowed()');
  f_kept oid := to_regprocedure('public.demo_reset_kept_bookings(uuid)');
  f_rand oid := to_regprocedure('public.demo_rand(text)');
  f_ts oid := to_regprocedure('public.demo_reset_local_ts(date, numeric, text)');
  src text;
  f oid;
begin
  -- the switch
  assert to_regclass('public.demo_reset_teams') is not null, 'demo_reset_teams exists';
  assert (select relrowsecurity from pg_class where oid = 'public.demo_reset_teams'::regclass), 'demo_reset_teams has RLS on';
  assert exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'demo_reset_teams' and cmd = 'SELECT'
                   and qual like '%is_super_admin%'), 'only super admins can read demo_reset_teams';
  assert not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'demo_reset_teams' and cmd <> 'SELECT'),
    'no write policy on demo_reset_teams (the service role or the migration session lists a team)';
  assert not has_table_privilege('anon', 'public.demo_reset_teams', 'select'), 'anon cannot read demo_reset_teams';
  assert not has_table_privilege('authenticated', 'public.demo_reset_teams', 'insert')
     and not has_table_privilege('authenticated', 'public.demo_reset_teams', 'update')
     and not has_table_privilege('authenticated', 'public.demo_reset_teams', 'delete'), 'signed-in users cannot list a team';
  assert exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'demo_refresh_log' and column_name = 'team_id'),
    'demo_refresh_log knows the team of each row';

  -- the functions
  foreach f in array array[f_reset, f_tick, f_add, f_log, f_guard, f_kept, f_rand, f_ts] loop
    assert f is not null, 'every demo reset function exists';
  end loop;
  assert (select prosecdef from pg_proc where oid = f_reset) and (select prosecdef from pg_proc where oid = f_tick),
    'reset and tick run as their owner (security definer)';
  assert (select proconfig::text like '%search_path=public, pg_temp%' from pg_proc where oid = f_reset)
     and (select proconfig::text like '%search_path=public, pg_temp%' from pg_proc where oid = f_tick),
    'reset and tick pin their search_path';

  -- who can run them: signed-in callers reach the function, which refuses anyone but a super admin
  assert not has_function_privilege('anon', f_reset, 'execute') and not has_function_privilege('anon', f_tick, 'execute'),
    'anon cannot run reset or tick';
  assert has_function_privilege('authenticated', f_reset, 'execute') and has_function_privilege('service_role', f_reset, 'execute'),
    'signed-in callers and the service role reach reset_demo_team';
  foreach f in array array[f_add, f_log, f_guard, f_kept, f_rand, f_ts] loop
    assert not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute'),
      format('helper %s is internal', f::regprocedure);
  end loop;
  select prosrc into src from pg_proc where oid = f_guard;
  assert src like '%is_super_admin%' and src like '%authenticator%' and src like '%service_role%',
    'the caller check refuses API callers who are neither a super admin nor the service role';

  -- hands off: the test cars' bookings (the owner's live payment tests) and any booking with a Stripe id
  select prosrc into src from pg_proc where oid = f_kept;
  assert src like '%current_rate, 0) < 100%' and src like '%operator_payment_intent_id is not null%'
     and src like '%exotiq_payment_intent_id is not null%' and src like '%stripe_payment_intent_id is not null%'
     and src like '%stripe_charge_id is not null%' and src like '%stripe_refund_id is not null%',
    'demo_reset_kept_bookings lists the test cars'' bookings and every booking with a Stripe id';

  select prosrc into src from pg_proc where oid = f_reset;
  assert src like '%demo_reset_kept_bookings(p_team)%'
     and (length(src) - length(replace(src, 'from demo_kept k', ''))) / length('from demo_kept k') >= 15,
    'reset_demo_team keeps its hands off the test cars'' bookings and Stripe-linked bookings in every step';
  assert src like '%Test car — closed by the demo reset%' and src like '%k.test_car and not k.stripe%',
    'stale rentals on a test car are cancelled (no Stripe id), with no money';
  assert src like '%k.stripe and b.status = ''confirmed'' and b.end_date < p_now%'
     and src like '%paid_test_completed%' and src like '%platform_fee_amount = (l.before ->> ''platform_fee_amount'')::numeric%'
     and src like '%ownership_type = ''partnered''%',
    'a paid Stripe-linked booking that ended while confirmed is marked completed, status only (fee snapshot put back, no partner car)';
  assert src like '%c_canary%' and src like '%k.stripe%',
    'on a test car only the canary''s bookings are removed, and never one with a Stripe id';
  assert src like '%not (v.id = any(v_test))%', 'the test cars keep their totals';
  assert src like '%demo_reset_caller_allowed()%' and src like '%from demo_reset_teams where team_id = p_team and enabled%',
    'reset_demo_team checks the caller and that the team is listed';
  assert src like '%pg_advisory_xact_lock%', 'one run at a time per team';
  assert src !~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'no team id (or any uuid) written in the reset';
  -- the money rule (src/lib/paymentLegs.ts): Exotiq's charge rows are never counted or changed as the operator's
  assert (length(src) - length(replace(src, 'not in (''fee'', ''extension_fees'')', ''))) / length('not in (''fee'', ''extension_fees'')') >= 5,
    'every payment rule in the reset leaves Exotiq''s fee / extension_fees rows out';
  assert src like '%stripe_payment_intent_id is null%', 'rows with Stripe ids are never changed';
  assert src like '%generated:late_return%' or src like '%late_return%', 'the late return is planted';
  assert src like '%overdue_balance%' and src like '%insurance_expiring%' and src like '%maintenance_due%'
     and src like '%''request''%', 'the other four red flags are planted';
  select prosrc into src from pg_proc where oid = f_tick;
  assert src like '%demo_reset_kept_bookings(p_team)%' and src like '%not (id = any(v_kept))%',
    'tick_demo_team never picks up or returns a hands-off booking';
  assert src like '%demo_reset_caller_allowed()%' and src like '%from demo_reset_teams where team_id = p_team and enabled%',
    'tick_demo_team checks the caller and that the team is listed';
  select prosrc into src from pg_proc where oid = f_add;
  assert src like '%''fee'', ''completed''%' and src like '%Demo record — no Stripe charge%',
    'generated marketplace rentals carry Exotiq''s charge as its own fee row; every generated payment is a demo record';
  assert src !~ 'stripe_payment_intent_id\s*,', 'generated payments have no Stripe ids';
  raise notice 'demo_team_reset: all checks passed';
end $$;
