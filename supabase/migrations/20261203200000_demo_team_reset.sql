-- Demo team reset: makes a demo team look like a healthy, busy exotic-car rental business, relative to now().
--
-- Why: nothing finishes a booking on its own, so a demo team's seeded bookings go stale. On the practice copy the
-- demo team had 701 past bookings still "confirmed" (never picked up), nothing today or ahead, payment rows in
-- statuses the app does not count as money in (455 "balances outstanding", $2.2M), 2% utilization, QA test records
-- in its payment history, and months-old overdue tasks, expired documents and out-of-rotation cars.
--
-- What it adds:
--   public.demo_reset_teams     the switch: a team is reset only while it is listed here (enabled). No team id is
--                               written in code; the owner lists the demo team once per environment
--                               (supabase/snippets/demo_team_reset_setup.sql).
--   public.reset_demo_team()    one team, idempotent: run twice at the same moment, the second run plans the same.
--   public.tick_demo_team()     cheap, for a schedule between resets: picks up and returns what is due and closes
--                               today's prep tasks, so "today" stays true all day (the planted late return stays).
--   demo_refresh_log.team_id    the undo log (from 20261119000000) records the team, so a team's entries are pruned
--                               after 60 days (tick entries after 7).
--   helpers (internal): demo_reset_caller_allowed, demo_reset_add_booking, demo_reset_log_rows, demo_reset_local_ts,
--                       demo_rand (a repeatable pseudo-random number from a seed).
--
-- What reset_demo_team() does, in order (every row it changes or deletes is copied to demo_refresh_log first, and
-- every row it adds is logged, so supabase/snippets/undo_demo_team_reset.sql can put a run back):
--   1. Drops rows a previous reset added that have not happened yet (ending today or later, and a planted late
--      return or overdue balance still open), so today and the weeks ahead are planned again from scratch.
--   0. Hands off: the team's test cars (rented under 100 a day; the owner runs live payment tests on them) are not
--      part of the demo. Their bookings and payments are never deleted or changed, with two exceptions: the automated
--      canary's bookings go with the canary (step 2), and stale ones (requests whose pickup passed, rentals that ended
--      while confirmed or active) are cancelled, with no payment added, changed or refunded (step 3). Anywhere in the
--      team, a booking or payment that carries a Stripe id is never deleted or changed (demo_reset_kept_bookings),
--      with one exception: a paid one that ended while still confirmed (a payment test nobody closed) is marked
--      completed, its status and nothing else (step 3; not on a partner's car, where completing adds a payout).
--      The cars themselves keep their rate and totals; their upkeep (tasks, work orders, maintenance, documents,
--      claims) is tidied like any other car's, and their status follows their own bookings.
--   2. Takes the cars listed in settings.archive_vehicle_ids out of the demo (archived and retired, like a car the
--      operator sold) with all their bookings and payments (none of the hands-off ones). Removes QA / test records
--      that are over (a test still in progress is left alone): test customers (names with qa, e2e, smoke, redteam,
--      test, verify, dummy, canary, or a placeholder name; placeholder.com or exotiq.ai addresses), their bookings and
--      payments; test charges (a booking under 50); marketplace bookings that never went ahead (cancelled / declined
--      / expired / refunded) and were not made by a reset; payments noted "test". A booking with a legal assent is
--      cancelled instead (assents are append-only).
--   3. Closes stale bookings: requests whose pickup passed are cancelled ("Request expired"); confirmed / active
--      rentals that ended are about 91.5% completed, 5% cancelled by the customer (payments refunded), 3.5% no-show
--      (cancelled, deposit kept); one overlapping a kept rental on the same car, or on another team's car, is
--      cancelled. On a test car they are cancelled ("Test car — closed by the demo reset"), money untouched. A paid
--      booking with a Stripe id that ended while confirmed is marked completed (status only; payments untouched).
--   4. Money: payment rows in statuses the app does not count ('succeeded', 'paid', 'deposit_paid', 'partial')
--      become 'completed'; pending rows are settled on completed rentals and voided on cancelled ones; seeded rows
--      recorded twice are removed; every completed rental is then paid in full (a deposit at booking, the rest before
--      pickup). Held security deposits on finished rentals are released. Exotiq's charge rows (payment_type 'fee' /
--      'extension_fees', src/lib/paymentLegs.ts) are never changed and never counted as the operator's money; rows
--      with Stripe ids, and every payment on a hands-off booking, are never changed or deleted.
--   5. Plans today, each car's rentals fitting around its others: about the target share of the fleet out, 3
--      pickups (1 already out once the morning has passed) and 3 returns (1 back once the morning has passed).
--   6. Fills the last 90 days around existing bookings so each car lands near its own target (team 62%, pricier
--      cars lower), and the next 45 days with only what would already be booked by now (booked 1–45 days ahead, most
--      within two weeks), so the books thin out further ahead. Rentals of 2–7 days, paid in full before pickup;
--      ~10% through the marketplace (two charges: the operator's 'rental' row and Exotiq's 'fee' row). All demo
--      records: no Stripe ids, no Stripe calls.
--   7. Plants exactly five red flags: one late return (due back yesterday 6 pm), one overdue balance (out since two
--      days, card declined, nothing paid), one vehicle insurance policy expiring in 12 days, one maintenance due
--      tomorrow, one marketplace request waiting for 3 hours.
--   8. Clears the rest: old tasks done (only today's prep and check-in tasks open), work orders completed and cars
--      back in rotation, old maintenance completed, expired or soon-expiring documents renewed, renters' licence and
--      insurance dates renewed when within 30 days, open damage claims resolved, partner payouts paid for rentals
--      returned over 14 days ago (demo record, no transfer) and voided for rentals that did not happen, payout review
--      flags cleared, car revenue and 30-day utilization recomputed, and the in-app notifications the run's own
--      triggers created removed.
--
-- Settings (demo_reset_teams.settings, all optional): target_utilization (0.62), history_days (90), horizon_days
-- (45), pickups_today (3), returns_today (3), marketplace_share (0.10), archive_vehicle_ids (cars to take out of the
-- demo; row ids, set at run time, never in code). Cars rented under 100 a day are the team's test cars: they stay,
-- are never planned on, are not counted in the fleet, and their bookings and payments are hands off (step 0).
--
-- Who can run it: a direct database session (the migration session, pg_cron), the service role, or a signed-in super
-- admin (for a "Refresh demo data" button). A signed-in user who is not a super admin never; never a team that is not
-- listed. No emails: generated bookings use the team's own demo customers and the waiting request an example.com
-- address. On production, rent-payment-scheduler cancels a marketplace request after 72 hours and emails the team's
-- operators 12 hours before; a daily reset plants a fresh request long before that.
-- The in-app notifications the triggers create are deleted in the same transaction, but a signed-in demo user may
-- see them flash by over realtime: run it at night.

---------------------------------------------------------------------------------------------------------------------
-- The switch
---------------------------------------------------------------------------------------------------------------------

create table if not exists public.demo_reset_teams (
  team_id uuid primary key references public.teams(id) on delete cascade,
  enabled boolean not null default true,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on table public.demo_reset_teams is
  'Teams that reset_demo_team() may rebuild (demo teams only). Written by the service role or the migration session.';

alter table public.demo_reset_teams enable row level security;
drop policy if exists demo_reset_teams_super_admin_read on public.demo_reset_teams;
create policy demo_reset_teams_super_admin_read on public.demo_reset_teams
  for select to authenticated using (public.is_super_admin(auth.uid()));
revoke all on public.demo_reset_teams from public, anon, authenticated;
grant select on public.demo_reset_teams to authenticated;
grant all on public.demo_reset_teams to service_role;

---------------------------------------------------------------------------------------------------------------------
-- The undo log (demo_refresh_log, from 20261119000000) learns which team a row belongs to, so a team's old entries
-- can be pruned
---------------------------------------------------------------------------------------------------------------------

alter table public.demo_refresh_log add column if not exists team_id uuid;
create index if not exists demo_refresh_log_team_run_at_idx on public.demo_refresh_log (team_id, run_at);
create index if not exists demo_refresh_log_row_id_idx on public.demo_refresh_log (row_id);

---------------------------------------------------------------------------------------------------------------------
-- Helpers
---------------------------------------------------------------------------------------------------------------------

-- A number in [0, 1) from a text seed: the same seed always gives the same number, so a run is repeatable.
create or replace function public.demo_rand(p_seed text)
returns double precision
language sql
immutable
parallel safe
as $fn$
  select ('x' || substr(md5(p_seed), 1, 8))::bit(32)::bigint / 4294967296.0
$fn$;

-- A local wall-clock time on a local date, in the team's time zone.
create or replace function public.demo_reset_local_ts(p_day date, p_hours numeric, p_tz text)
returns timestamptz
language sql
stable
as $fn$
  select (p_day + p_hours * interval '1 hour') at time zone p_tz
$fn$;

-- Logs rows for undo: their current state (p_inserted = false) or that the run added them (p_inserted = true).
create or replace function public.demo_reset_log_rows(p_run uuid, p_table text, p_ids uuid[], p_action text,
                                                      p_inserted boolean default false)
returns integer
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  n integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return 0;
  end if;
  if p_table not in ('bookings', 'payments', 'partner_payouts', 'vehicle_tasks', 'work_orders', 'maintenance_schedules',
                     'customers', 'documents', 'damage_claims', 'vehicles', 'customer_notes', 'identity_verifications',
                     'vehicle_expenses', 'vehicle_inspections', 'messages', 'automated_messages', 'tenant_invoices') then
    raise exception 'demo_reset_log_rows: unexpected table %', p_table;
  end if;
  if p_inserted then
    insert into public.demo_refresh_log (run_id, table_name, row_id, action, before, team_id)
    select p_run, p_table, x, p_action, null, nullif(current_setting('demo.reset_team', true), '')::uuid from unnest(p_ids) x;
  else
    execute format(
      'insert into public.demo_refresh_log (run_id, table_name, row_id, action, before, team_id)
       select $1, %L, x.id, $2, to_jsonb(x), $4 from public.%I x where x.id = any($3)', p_table, p_table)
    using p_run, p_action, p_ids, nullif(current_setting('demo.reset_team', true), '')::uuid;
  end if;
  get diagnostics n = row_count;
  return n;
end
$fn$;

-- Who may reset or tick a demo team: a signed-in super admin; through the API otherwise only the service role;
-- a direct database session (the migration session, pg_cron) always. A signed-in user who is not a super admin never,
-- whichever way auth.uid() reads its claims.
create or replace function public.demo_reset_caller_allowed()
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_uid uuid := auth.uid();
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
                          nullif(current_setting('request.jwt.claim.role', true), ''));
begin
  if v_uid is not null then
    return coalesce(public.is_super_admin(v_uid), false);
  end if;
  if session_user::text = 'authenticator' or v_role is not null then
    return v_role = 'service_role';
  end if;
  return true;
end
$fn$;

-- The team's bookings the reset and the tick keep their hands off: every booking on a test car (rented under 100 a
-- day: the owner's live payment tests run there), and every booking that carries a Stripe id, on the booking or on
-- one of its payments (a real or Stripe test-mode charge). test_car / stripe say which.
create or replace function public.demo_reset_kept_bookings(p_team uuid)
returns table (id uuid, test_car boolean, stripe boolean)
language sql
stable
set search_path = public, pg_temp
as $fn$
  with test as (
    select array(select v.id from vehicles v where v.team_id = p_team and coalesce(v.current_rate, 0) < 100) as cars
  ), b as (
    select b.id, coalesce(b.vehicle_id = any(test.cars), false) as test_car,
           (b.operator_payment_intent_id is not null or b.exotiq_payment_intent_id is not null
            or exists (select 1 from payments p
                        where p.booking_id = b.id
                          and (p.stripe_payment_intent_id is not null or p.stripe_charge_id is not null
                               or p.stripe_refund_id is not null))) as stripe
      from bookings b, test
     where b.team_id = p_team
  )
  select b.id, b.test_car, b.stripe from b where b.test_car or b.stripe
$fn$;

-- Adds one rental (booking + its payment rows) for reset_demo_team(). Returns the booking id.
--   p_role: history | future | out | late_return | overdue_balance | return_today | returned_today |
--           pickup_today | picked_up_today | request
create or replace function public.demo_reset_add_booking(
  p_run uuid, p_team uuid, p_owner uuid, p_vehicle uuid, p_customer uuid,
  p_start timestamptz, p_end timestamptz, p_created timestamptz, p_now timestamptz,
  p_source text, p_role text)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  c_note constant text := 'Demo record — no Stripe charge';
  v record;
  c record;
  t record;
  v_days integer;
  v_rate numeric;
  v_total numeric;
  v_status text;
  v_paid boolean := p_role not in ('overdue_balance', 'request');
  v_mkt boolean := p_source = 'marketplace';
  v_fee_cents bigint := 0;
  v_platform_cents bigint := 0;
  v_protection_cents bigint := 0;
  v_processing_cents bigint := 0;
  v_delivery boolean;
  v_id uuid;
  v_pay uuid[];
  v_split timestamptz;
  v_split_ok boolean;
begin
  select x.id, x.name, x.current_rate, x.location_id, x.default_mileage_limit, x.mileage_overage_rate,
         l.name as location_name
    into v
    from vehicles x left join locations l on l.id = x.location_id
   where x.id = p_vehicle;
  select x.id, x.full_name, x.email, x.phone into c from customers x where x.id = p_customer;
  select x.default_mileage_limit, x.default_mileage_overage_rate into t from teams x where x.id = p_team;

  v_days := greatest(round(extract(epoch from p_end - p_start) / 86400.0)::integer, 1);
  v_rate := round(v.current_rate * case when v_days >= 7 then 0.85 when v_days >= 5 then 0.90
                                        when v_days >= 3 then 0.95 else 1 end / 5) * 5;
  v_delivery := not v_mkt and public.demo_rand(p_vehicle::text || p_start::text || ':delivery') < 0.15;
  v_total := v_rate * v_days + case when v_delivery then 150 else 0 end;

  v_status := case
    when p_role = 'request' then 'requested'
    when p_role in ('late_return', 'overdue_balance', 'out', 'return_today', 'picked_up_today') then 'active'
    when p_end <= p_now then 'completed'
    when p_start <= p_now then 'active'
    else 'confirmed' end;

  if v_mkt then
    v_platform_cents := round(v_total * 10);                       -- Exotiq booking fee, 10% of the rental
    v_protection_cents := 9500 * v_days;                           -- protection, $95 a day
    v_processing_cents := round((v_total * 100 + v_platform_cents + v_protection_cents) * 0.029);
    v_fee_cents := v_platform_cents + v_protection_cents + v_processing_cents;
  end if;

  insert into bookings (
    team_id, user_id, vehicle_id, vehicle_name, customer_id, customer_name, customer_email, customer_phone,
    start_date, end_date, status, booking_source, rental_duration_type, currency,
    daily_rate, subtotal, total_value, tax_amount, deposit_amount, balance_due, payment_status, paid_at,
    requires_delivery, delivery_fee, delivery_address,
    pickup_location_id, dropoff_location_id, pickup_location, dropoff_location,
    mileage_limit, mileage_overage_fee,
    platform_fee_cents, protection_total_cents, processing_fee_cents, state_fee_cents, exotiq_charge_cents,
    confirmed_at, created_at, updated_at)
  values (
    p_team, p_owner, v.id, v.name, c.id, c.full_name, c.email, c.phone,
    p_start, p_end, v_status, p_source, 'multiday', 'USD',
    v_rate, v_total, v_total, 0,
    case when v_mkt then 0 else round(v_total * 0.3, 2) end,
    case when v_paid then 0 else v_total end,
    case when v_paid then 'paid' else 'pending' end,
    case when v_paid then p_created end,
    v_delivery, case when v_delivery then 150 end, case when v_delivery then 'Client residence' end,
    v.location_id, v.location_id, coalesce(v.location_name, 'Main location'), coalesce(v.location_name, 'Main location'),
    coalesce(nullif(v.default_mileage_limit, 0), nullif(t.default_mileage_limit, 0)),
    coalesce(nullif(v.mileage_overage_rate, 0), nullif(t.default_mileage_overage_rate, 0)),
    case when v_mkt then v_platform_cents end, case when v_mkt then v_protection_cents end,
    case when v_mkt then v_processing_cents else 0 end, 0,
    case when v_mkt and v_paid then v_fee_cents else 0 end,
    case when v_status <> 'requested' then p_created + interval '20 minutes' end,
    p_created, p_created)
  returning id into v_id;
  perform demo_reset_log_rows(p_run, 'bookings', array[v_id], 'generated:' || p_role, true);

  -- Payment rows (demo records, no Stripe ids), all before pickup so nothing is left owing. Marketplace: the
  -- operator's rental and Exotiq's fee, both at booking. Others: in full at booking, or (about half, when the
  -- second date has passed) a 30% deposit at booking and the balance halfway to pickup.
  v_split := p_created + (p_start - p_created) / 2;
  v_split_ok := v_split <= p_now and public.demo_rand(p_vehicle::text || p_start::text || ':split') < 0.5;
  with ins as (
    insert into payments (booking_id, team_id, customer_id, user_id, amount, payment_type, payment_status,
                          payment_method, transaction_date, notes, created_at)
    select v_id, p_team, c.id, p_owner, x.amount, x.ptype, x.pstatus, x.method, x.at, c_note, x.at
      from (values
        -- marketplace, paid
        (v_mkt and v_paid, v_total, 'rental', 'completed', 'stripe', p_created),
        (v_mkt and v_paid and v_fee_cents > 0, round(v_fee_cents / 100.0, 2), 'fee', 'completed', 'stripe', p_created),
        -- direct and others: in full at booking
        (not v_mkt and v_paid and not v_split_ok, v_total, 'rental', 'completed', 'card', p_created),
        -- or a deposit at booking and the balance before pickup
        (not v_mkt and v_paid and v_split_ok, round(v_total * 0.3, 2), 'deposit', 'completed', 'card', p_created),
        (not v_mkt and v_paid and v_split_ok, v_total - round(v_total * 0.3, 2), 'balance', 'completed', 'card', v_split),
        -- the overdue balance: the card on file was declined at pickup
        (p_role = 'overdue_balance', v_total, 'balance', 'pending', 'card', p_start)
      ) as x(want, amount, ptype, pstatus, method, at)
     where x.want
    returning id
  )
  select array_agg(id) into v_pay from ins;
  perform demo_reset_log_rows(p_run, 'payments', v_pay, 'generated:' || p_role, true);
  return v_id;
end
$fn$;

---------------------------------------------------------------------------------------------------------------------
-- The reset
---------------------------------------------------------------------------------------------------------------------

create or replace function public.reset_demo_team(p_team uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  c_live constant text[] := array['pending', 'pending_payment', 'requested', 'pending_documents', 'confirmed', 'active', 'completed'];
  c_open constant text[] := array['pending', 'pending_payment', 'requested', 'pending_documents', 'confirmed', 'active'];
  c_active_wo constant text[] := array['new', 'triaged', 'scheduled', 'in_progress', 'blocked_parts', 'blocked_vendor', 'qa_review'];
  c_note constant text := 'Demo record — no Stripe charge';
  c_qa_name constant text := '(\m(qa|e2e|smoke|redteam|test|verify|dummy|canary)\M|^\s*(customer name|john doe|jane doe)\s*$)';
  c_canary constant text := '\mcanary\M';
  c_test_car_reason constant text := 'Test car — closed by the demo reset';
  c_qa_email constant text := '(@placeholder\.com$|@exotiq\.ai$|^(qa|e2e|smoke|test)[-.+_])';
  v_run uuid := gen_random_uuid();
  v_cfg record;
  v_team record;
  v_tz text;
  v_today date;
  v_day0 timestamptz;
  v_day1 timestamptz;
  v_hour numeric;
  v_u numeric;
  v_hist integer;
  v_horizon integer;
  v_pickups integer;
  v_returns integer;
  v_mkt numeric;
  v_fleet uuid[];
  v_cust uuid[];
  v_busy_now integer;
  v_expenses_before uuid[];
  v_payouts_before uuid[];
  v_archive uuid[];
  v_test uuid[];
  v_f integer;
  v_out integer;
  v_i integer;
  v_car uuid;
  v_rate numeric;
  v_ucar numeric;
  v_len integer;
  v_s timestamptz;
  v_e timestamptz;
  v_t timestamptz;
  v_a timestamptz;
  v_z timestamptz;
  v_busy numeric;
  v_fill numeric;
  v_idle numeric;
  v_created timestamptz;
  v_src text;
  v_seed text;
  v_id uuid;
  v_req_car uuid;
  v_maint_car uuid;
  v_hours numeric[];
  ids uuid[];
  keep uuid[];
  n integer;
  r record;
  g record;
  summary jsonb := '{}'::jsonb;
  missing text[] := '{}';
  v_last_vehicle uuid;
  v_last_end timestamptz;
  v_outcome text;
  v_h double precision;
  c_lengths constant integer[] := array[2, 2, 3, 3, 3, 4, 4, 5, 6, 7];
begin
  if not public.demo_reset_caller_allowed() then
    raise exception 'reset_demo_team: only a super admin can reset a demo team' using errcode = '42501';
  end if;
  select * into v_cfg from demo_reset_teams where team_id = p_team and enabled;
  if not found then
    raise exception 'reset_demo_team: team % is not listed (enabled) in demo_reset_teams', p_team using errcode = '42501';
  end if;
  select * into v_team from teams where id = p_team;
  if not found then
    raise exception 'reset_demo_team: team % not found', p_team;
  end if;
  -- one run at a time per team; no "table does not exist, skipping" notices from the scratch tables
  perform pg_advisory_xact_lock(hashtext('reset_demo_team:' || p_team::text));
  perform set_config('client_min_messages', 'warning', true);
  perform set_config('demo.reset_team', p_team::text, true);
  -- the log keeps 60 days of this team's runs (enough to undo a run, and to know what earlier resets planned)
  delete from demo_refresh_log where team_id = p_team and run_at < p_now - interval '60 days';

  v_tz := coalesce(nullif(v_team.timezone, ''), 'America/Phoenix');
  v_today := (p_now at time zone v_tz)::date;
  v_day0 := demo_reset_local_ts(v_today, 0, v_tz);
  v_day1 := demo_reset_local_ts(v_today + 1, 0, v_tz);
  v_hour := extract(epoch from (p_now at time zone v_tz) - v_today::timestamp) / 3600.0;
  v_u := least(greatest(coalesce((v_cfg.settings ->> 'target_utilization')::numeric, 0.62), 0.2), 0.9);
  v_hist := least(greatest(coalesce((v_cfg.settings ->> 'history_days')::integer, 90), 30), 180);
  v_horizon := least(greatest(coalesce((v_cfg.settings ->> 'horizon_days')::integer, 45), 14), 120);
  v_pickups := least(greatest(coalesce((v_cfg.settings ->> 'pickups_today')::integer, 3), 0), 10);
  v_returns := least(greatest(coalesce((v_cfg.settings ->> 'returns_today')::integer, 3), 0), 10);
  v_mkt := least(greatest(coalesce((v_cfg.settings ->> 'marketplace_share')::numeric, 0.10), 0), 0.5);
  summary := jsonb_build_object('run_id', v_run, 'ran_at', p_now, 'timezone', v_tz, 'target_utilization', v_u);
  v_expenses_before := array(select id from vehicle_expenses where team_id = p_team);
  v_payouts_before := array(select id from partner_payouts where team_id = p_team);
  -- partner payouts react to booking changes through a trigger: keep them all as they were, for the undo
  perform demo_reset_log_rows(v_run, 'partner_payouts', v_payouts_before, 'payout_before_run');

  -- 0. Hands off: bookings on the test cars and bookings with a Stripe id (see the header). demo_kept holds them for
  -- the whole run; every step below leaves them and their payments alone, except where it says otherwise.
  v_test := array(select id from vehicles where team_id = p_team and coalesce(current_rate, 0) < 100);
  drop table if exists demo_kept;
  create temp table demo_kept on commit drop as select * from demo_reset_kept_bookings(p_team);
  alter table demo_kept add primary key (id);
  summary := summary || jsonb_build_object('test_cars', cardinality(v_test),
                                           'hands_off_bookings', (select count(*) from demo_kept),
                                           'hands_off_with_stripe_ids', (select count(*) from demo_kept where stripe));

  ---------------------------------------------------------------------------------------------------------------
  -- 1. What a previous reset added that has not happened yet is planned again
  ---------------------------------------------------------------------------------------------------------------
  -- (and a planted late return or overdue balance still open: they are planted again, not closed)
  ids := array(select b.id from bookings b
                where b.team_id = p_team and not exists (select 1 from demo_kept k where k.id = b.id)
                  and exists (select 1 from demo_refresh_log l where l.table_name = 'bookings' and l.row_id = b.id
                                and l.action like 'generated:%' and l.before is null
                                and (b.end_date >= v_day0
                                     or (l.action in ('generated:late_return', 'generated:overdue_balance')
                                         and b.status = 'active'))));
  perform demo_reset_log_rows(v_run, 'payments', array(select id from payments where booking_id = any(ids)), 'deleted:replanned');
  perform demo_reset_log_rows(v_run, 'partner_payouts', array(select id from partner_payouts where booking_id = any(ids)), 'deleted:replanned');
  perform demo_reset_log_rows(v_run, 'bookings', ids, 'deleted:replanned');
  delete from partner_payouts where booking_id = any(ids);
  delete from bookings where id = any(ids);
  summary := summary || jsonb_build_object('replanned_removed', cardinality(ids));

  for r in select l.table_name, array_agg(l.row_id) as row_ids from demo_refresh_log l
            where l.table_name in ('vehicle_tasks', 'maintenance_schedules', 'customers') and l.action like 'generated:%'
              and l.before is null
            group by l.table_name loop
    if r.table_name = 'vehicle_tasks' then
      ids := array(select id from vehicle_tasks where team_id = p_team and id = any(r.row_ids));
      perform demo_reset_log_rows(v_run, 'vehicle_tasks', ids, 'deleted:replanned');
      delete from vehicle_tasks where id = any(ids);
    elsif r.table_name = 'maintenance_schedules' then
      ids := array(select id from maintenance_schedules where team_id = p_team and id = any(r.row_ids)
                      and coalesce(status, '') <> 'completed');
      perform demo_reset_log_rows(v_run, 'maintenance_schedules', ids, 'deleted:replanned');
      delete from maintenance_schedules where id = any(ids);
    end if;
  end loop;

  ---------------------------------------------------------------------------------------------------------------
  -- 2. Cars taken out of the demo, and QA / test records
  ---------------------------------------------------------------------------------------------------------------
  -- Cars listed in the settings (archive_vehicle_ids) leave the fleet: archived and retired, like a car the operator
  -- sold, and their bookings go with them so they show nowhere (history, revenue, utilization). Logged for undo.
  v_archive := array(select x::uuid from jsonb_array_elements_text(
                       case when jsonb_typeof(v_cfg.settings -> 'archive_vehicle_ids') = 'array'
                            then v_cfg.settings -> 'archive_vehicle_ids' else '[]'::jsonb end) x);
  ids := array(select id from vehicles where team_id = p_team and id = any(v_archive)
                  and (archived_at is null or coalesce(status, '') <> 'retired'));
  perform demo_reset_log_rows(v_run, 'vehicles', ids, 'vehicle_archived');
  update vehicles set archived_at = coalesce(archived_at, p_now), status = 'retired' where id = any(ids);
  summary := summary || jsonb_build_object('cars_archived', cardinality(ids));

  drop table if exists demo_qa_customers;
  create temp table demo_qa_customers on commit drop as
  select id from customers
   where team_id = p_team and (coalesce(full_name, '') ~* c_qa_name or coalesce(email, '') ~* c_qa_email);

  -- the bookings to remove: every booking on a car taken out of the demo, and QA / test bookings that are over
  -- (a test still in progress is left alone). Never a hands-off booking, except the automated canary's on a test
  -- car (none of them carries a Stripe id): the canary goes, the owner's own tests stay.
  drop table if exists demo_qa_bookings;
  create temp table demo_qa_bookings on commit drop as
  select b.id from bookings b
   where b.team_id = p_team
     and not exists (select 1 from demo_kept k
                      where k.id = b.id
                        and (k.stripe
                             or not (coalesce(b.customer_name, '') ~* c_canary
                                     or b.customer_id in (select c.id from customers c
                                                           where c.team_id = p_team and c.full_name ~* c_canary))))
     and (b.vehicle_id = any(v_archive)
          or ((b.end_date < p_now or b.status in ('cancelled', 'declined', 'payment_expired', 'refunded'))
              and (b.customer_id in (select id from demo_qa_customers)
                   or coalesce(b.customer_name, '') ~* c_qa_name or coalesce(b.customer_email, '') ~* c_qa_email
                   -- a test charge
                   or coalesce(b.total_value, 0) < 50
                   -- marketplace bookings on a demo team that never went ahead are staff tests of the booking flow
                   or (b.booking_source = 'marketplace' and b.status in ('cancelled', 'declined', 'payment_expired', 'refunded')
                       and not exists (select 1 from demo_refresh_log l where l.table_name = 'bookings' and l.row_id = b.id
                                         and l.action like 'generated:%')))));

  -- legal assents are append-only: a QA booking that has one is cancelled, not deleted
  ids := array(select q.id from demo_qa_bookings q where exists (select 1 from legal_assents a where a.booking_id = q.id));
  if cardinality(ids) > 0 then
    perform demo_reset_log_rows(v_run, 'bookings', ids, 'qa_cancelled');
    update bookings set status = 'cancelled', cancelled_at = coalesce(cancelled_at, p_now),
                        cancellation_reason = coalesce(cancellation_reason, 'Test booking')
     where id = any(ids) and status <> 'cancelled';
    delete from demo_qa_bookings where id = any(ids);
  end if;
  -- the QA customers that go are those left with no booking once these are gone, and with no payment carrying a
  -- Stripe id; the others keep their records
  delete from demo_qa_customers q
   where exists (select 1 from bookings b where b.customer_id = q.id
                   and not exists (select 1 from demo_qa_bookings x where x.id = b.id))
      or exists (select 1 from payments p where p.customer_id = q.id
                   and (p.stripe_payment_intent_id is not null or p.stripe_charge_id is not null or p.stripe_refund_id is not null));

  ids := array(select id from customer_notes
                where booking_id in (select id from demo_qa_bookings) or customer_id in (select id from demo_qa_customers));
  perform demo_reset_log_rows(v_run, 'customer_notes', ids, 'deleted:qa');
  delete from customer_notes where id = any(ids);
  ids := array(select id from identity_verifications where customer_id in (select id from demo_qa_customers));
  perform demo_reset_log_rows(v_run, 'identity_verifications', ids, 'deleted:qa');
  delete from identity_verifications where id = any(ids);

  ids := array(select p.id from payments p
                where p.team_id = p_team
                  and (p.booking_id in (select id from demo_qa_bookings)
                       or ((p.customer_id in (select id from demo_qa_customers) or coalesce(p.notes, '') ~* '\m(test|qa)\M')
                           and p.stripe_payment_intent_id is null and p.stripe_charge_id is null and p.stripe_refund_id is null
                           and not exists (select 1 from demo_kept k where k.id = p.booking_id))));
  perform demo_reset_log_rows(v_run, 'payments', ids, 'deleted:qa');
  delete from payments where id = any(ids);
  summary := summary || jsonb_build_object('qa_payments_removed', cardinality(ids));

  ids := array(select id from partner_payouts where booking_id in (select id from demo_qa_bookings));
  perform demo_reset_log_rows(v_run, 'partner_payouts', ids, 'deleted:qa');
  delete from partner_payouts where id = any(ids);

  ids := array(select id from demo_qa_bookings);
  select count(*) into n from bookings where id = any(ids) and vehicle_id = any(v_archive);
  -- rows that point at these bookings lose the link when they go (on delete set null): kept for the undo
  perform demo_reset_log_rows(v_run, 'documents', array(select id from documents where booking_id = any(ids)), 'booking_link_cleared');
  perform demo_reset_log_rows(v_run, 'damage_claims', array(select id from damage_claims where booking_id = any(ids)), 'booking_link_cleared');
  perform demo_reset_log_rows(v_run, 'vehicle_inspections', array(select id from vehicle_inspections where booking_id = any(ids)), 'booking_link_cleared');
  perform demo_reset_log_rows(v_run, 'messages', array(select id from messages where booking_id = any(ids)), 'booking_link_cleared');
  perform demo_reset_log_rows(v_run, 'automated_messages', array(select id from automated_messages where booking_id = any(ids)), 'booking_link_cleared');
  perform demo_reset_log_rows(v_run, 'tenant_invoices', array(select id from tenant_invoices where booking_id = any(ids)), 'booking_link_cleared');
  perform demo_reset_log_rows(v_run, 'bookings', ids, 'deleted:qa');
  delete from bookings where id = any(ids);
  summary := summary || jsonb_build_object('bookings_removed', cardinality(ids), 'bookings_removed_with_cars', n);

  ids := array(select q.id from demo_qa_customers q
                where not exists (select 1 from bookings b where b.customer_id = q.id));
  perform demo_reset_log_rows(v_run, 'documents', array(select id from documents where customer_id = any(ids)), 'customer_link_cleared');
  perform demo_reset_log_rows(v_run, 'damage_claims', array(select id from damage_claims where customer_id = any(ids)), 'customer_link_cleared');
  perform demo_reset_log_rows(v_run, 'automated_messages', array(select id from automated_messages where customer_id = any(ids)), 'customer_link_cleared');
  perform demo_reset_log_rows(v_run, 'payments', array(select id from payments where customer_id = any(ids)), 'customer_link_cleared');
  perform demo_reset_log_rows(v_run, 'customers', ids, 'deleted:qa');
  delete from customers where id = any(ids);
  summary := summary || jsonb_build_object('qa_customers_removed', cardinality(ids));

  ---------------------------------------------------------------------------------------------------------------
  -- 3. Stale bookings are closed
  ---------------------------------------------------------------------------------------------------------------
  -- Requests and unpaid holds whose pickup has passed were never answered: cancelled (on a test car too; never one
  -- with a Stripe id)
  ids := array(select b.id from bookings b
                where b.team_id = p_team and b.status in ('pending', 'pending_payment', 'requested', 'pending_documents')
                  and b.start_date < p_now
                  and not exists (select 1 from demo_kept k where k.id = b.id and k.stripe));
  perform demo_reset_log_rows(v_run, 'bookings', ids, 'stale_request_cancelled');
  update bookings set status = 'cancelled', cancelled_at = coalesce(cancelled_at, least(start_date, p_now)),
                      cancellation_reason = coalesce(cancellation_reason, 'Request expired')
   where id = any(ids);
  summary := summary || jsonb_build_object('stale_requests_cancelled', cardinality(ids));

  -- On a test car, confirmed / active rentals that have ended (old seeded ones; the owner's own tests carry Stripe
  -- ids and are not touched) are cancelled: no payment is added, changed or refunded
  ids := array(select b.id from bookings b join demo_kept k on k.id = b.id
                where b.team_id = p_team and k.test_car and not k.stripe
                  and b.status in ('confirmed', 'active') and b.end_date < p_now);
  perform demo_reset_log_rows(v_run, 'bookings', ids, 'test_car_rental_closed');
  update bookings set status = 'cancelled', cancelled_at = coalesce(cancelled_at, end_date),
                      cancellation_reason = coalesce(cancellation_reason, c_test_car_reason)
   where id = any(ids);
  summary := summary || jsonb_build_object('test_car_rentals_closed', cardinality(ids));

  -- A paid booking with a Stripe id (the owner's live or test-mode payment test) that ended while still confirmed
  -- shows as "never picked up": marked completed, the status and nothing else (owner, 2026-12-03). Its payments are
  -- not touched; the fee snapshot the status trigger recomputes is put back as it was. Not on a partner's car, where
  -- completing a booking adds a partner payout.
  ids := array(select b.id from bookings b join demo_kept k on k.id = b.id
                where b.team_id = p_team and k.stripe and b.status = 'confirmed' and b.end_date < p_now
                  and (b.paid_at is not null
                       or coalesce((select sum(p.amount) from payments p
                                     where p.booking_id = b.id and p.payment_status = 'completed'
                                       and coalesce(p.payment_type, '') not in ('fee', 'extension_fees')), 0)
                          >= b.total_value - 0.01)
                  and not exists (select 1 from vehicles v where v.id = b.vehicle_id and v.ownership_type = 'partnered'));
  perform demo_reset_log_rows(v_run, 'bookings', ids, 'paid_test_completed');
  update bookings set status = 'completed' where id = any(ids);
  update bookings b
     set platform_fee_base = (l.before ->> 'platform_fee_base')::numeric,
         platform_fee_percent_snapshot = (l.before ->> 'platform_fee_percent_snapshot')::numeric,
         platform_fee_amount = (l.before ->> 'platform_fee_amount')::numeric
    from demo_refresh_log l
   where l.run_id = v_run and l.table_name = 'bookings' and l.action = 'paid_test_completed' and l.row_id = b.id
     and (b.platform_fee_base, b.platform_fee_percent_snapshot, b.platform_fee_amount)
         is distinct from ((l.before ->> 'platform_fee_base')::numeric, (l.before ->> 'platform_fee_percent_snapshot')::numeric,
                           (l.before ->> 'platform_fee_amount')::numeric);
  summary := summary || jsonb_build_object('paid_tests_completed', cardinality(ids));

  -- Confirmed / active rentals that have ended: completed, or (a few) cancelled / no-show
  ids := array(select b.id from bookings b
                where b.team_id = p_team and b.status in ('confirmed', 'active') and b.end_date < p_now
                  and not exists (select 1 from demo_kept k where k.id = b.id));
  perform demo_reset_log_rows(v_run, 'bookings', ids, 'stale_rental_closed');
  perform demo_reset_log_rows(v_run, 'partner_payouts',
                              array(select id from partner_payouts where booking_id = any(ids)), 'payout_before_close');
  perform demo_reset_log_rows(v_run, 'payments',
                              array(select id from payments where booking_id = any(ids)
                                       and coalesce(payment_type, '') not in ('fee', 'extension_fees')
                                       and stripe_payment_intent_id is null and stripe_charge_id is null), 'payment_before_close');
  v_last_vehicle := null;
  v_last_end := null;
  for r in select b.id, b.vehicle_id, b.start_date, b.end_date, b.created_at, b.status,
                  (v.id is not null and v.team_id is distinct from p_team) as other_team_car
             from bookings b left join vehicles v on v.id = b.vehicle_id where b.id = any(ids)
            order by b.vehicle_id nulls last, b.start_date, b.id loop
    v_h := demo_rand(r.id::text || ':close');
    if r.other_team_car then
      v_outcome := 'other_team_car';            -- a booking on a car this team does not have: never completed here
    elsif r.vehicle_id is not null
       and ((r.vehicle_id = v_last_vehicle and r.start_date < v_last_end)
            or exists (select 1 from bookings o
                        where o.vehicle_id = r.vehicle_id and o.id <> r.id
                          and (o.status = 'completed'
                               or (o.status in ('confirmed', 'active') and exists (select 1 from demo_kept k where k.id = o.id)))
                          and not (o.id = any(ids)) and o.start_date < r.end_date and r.start_date < o.end_date)) then
      v_outcome := 'overlap';
    elsif r.status = 'active' then
      v_outcome := 'completed';                 -- the car went out; it came back
    elsif v_h < 0.035 then
      v_outcome := 'no_show';
    elsif v_h < 0.085 then
      v_outcome := 'cancelled';
    else
      v_outcome := 'completed';
    end if;
    if v_outcome = 'completed' then
      update bookings set status = 'completed', confirmed_at = coalesce(confirmed_at, created_at)
       where id = r.id;
      if r.vehicle_id is not null then
        v_last_vehicle := r.vehicle_id;
        v_last_end := r.end_date;
      end if;
    else
      update bookings
         set status = 'cancelled',
             cancelled_at = case when v_outcome = 'no_show' then r.start_date + interval '3 hours'
                                 else greatest(r.created_at, r.start_date - interval '3 days') end,
             cancellation_reason = case v_outcome when 'no_show' then 'No-show'
                                                  when 'overlap' then 'Double-booked — customer moved to another car'
                                                  when 'other_team_car' then 'Car is not in this fleet'
                                                  else 'Cancelled by customer' end
       where id = r.id;
      -- money on a cancelled rental: a no-show forfeits the deposit; otherwise it is refunded
      update payments p
         set payment_status = case when v_outcome = 'no_show' and p.payment_type = 'deposit' then 'completed' else 'refunded' end,
             refund_amount = case when v_outcome = 'no_show' and p.payment_type = 'deposit' then p.refund_amount else p.amount end,
             refund_reason = case when v_outcome = 'no_show' and p.payment_type = 'deposit' then p.refund_reason
                                  else 'Booking cancelled' end
       where p.booking_id = r.id and coalesce(p.payment_type, '') not in ('fee', 'extension_fees')
         and coalesce(p.payment_type, '') not ilike 'security%'
         and p.stripe_payment_intent_id is null and p.stripe_charge_id is null;
    end if;
  end loop;
  summary := summary || jsonb_build_object(
    'stale_rentals_closed', cardinality(ids),
    'stale_completed', (select count(*) from bookings where id = any(ids) and status = 'completed'),
    'stale_no_show', (select count(*) from bookings where id = any(ids) and cancellation_reason = 'No-show'),
    'stale_overlap_cancelled', (select count(*) from bookings where id = any(ids) and cancellation_reason like 'Double-booked%'),
    'stale_other_team_car_cancelled', (select count(*) from bookings where id = any(ids) and cancellation_reason = 'Car is not in this fleet'));

  ---------------------------------------------------------------------------------------------------------------
  -- 4. Money
  ---------------------------------------------------------------------------------------------------------------
  -- (every step here leaves the payments of hands-off bookings, and any row with a Stripe id, as they are)
  -- statuses the app does not count as money in
  ids := array(select p.id from payments p
                where p.team_id = p_team and p.payment_status in ('succeeded', 'paid', 'deposit_paid', 'partial')
                  and coalesce(p.payment_type, '') not in ('fee', 'extension_fees')
                  and p.stripe_payment_intent_id is null and p.stripe_charge_id is null and p.stripe_refund_id is null
                  and not exists (select 1 from demo_kept k where k.id = p.booking_id));
  perform demo_reset_log_rows(v_run, 'payments', ids, 'status_normalized');
  update payments set payment_status = 'completed' where id = any(ids);
  summary := summary || jsonb_build_object('payment_statuses_normalized', cardinality(ids));

  -- held security deposits on finished rentals are released
  ids := array(select p.id from payments p join bookings b on b.id = p.booking_id
                where p.team_id = p_team and p.payment_type ilike 'security%' and p.payment_status = 'held'
                  and (b.status not in ('active', 'confirmed') or b.end_date < p_now)
                  and p.stripe_payment_intent_id is null and p.stripe_charge_id is null and p.stripe_refund_id is null
                  and not exists (select 1 from demo_kept k where k.id = b.id));
  perform demo_reset_log_rows(v_run, 'payments', ids, 'security_deposit_released');
  update payments set payment_status = 'cancelled', hold_status = 'released' where id = any(ids);

  -- pending rows: settled on finished rentals, voided on cancelled ones
  ids := array(select p.id from payments p join bookings b on b.id = p.booking_id
                where p.team_id = p_team and p.payment_status in ('pending', 'overdue')
                  and coalesce(p.payment_type, '') not in ('fee', 'extension_fees') and b.status = 'completed'
                  and p.stripe_payment_intent_id is null and p.stripe_charge_id is null and p.stripe_refund_id is null
                  and not exists (select 1 from demo_kept k where k.id = b.id));
  perform demo_reset_log_rows(v_run, 'payments', ids, 'pending_settled');
  update payments p set payment_status = 'completed',
                        transaction_date = coalesce(p.transaction_date, b.end_date)
    from bookings b where b.id = p.booking_id and p.id = any(ids);
  ids := array(select p.id from payments p join bookings b on b.id = p.booking_id
                where p.team_id = p_team and p.payment_status in ('pending', 'overdue')
                  and coalesce(p.payment_type, '') not in ('fee', 'extension_fees')
                  and b.status in ('cancelled', 'declined', 'refunded', 'payment_expired')
                  and p.stripe_payment_intent_id is null and p.stripe_charge_id is null and p.stripe_refund_id is null
                  and not exists (select 1 from demo_kept k where k.id = b.id));
  perform demo_reset_log_rows(v_run, 'payments', ids, 'pending_voided');
  update payments set payment_status = 'cancelled' where id = any(ids);

  -- paid twice on a completed rental (seeded rows recorded twice): the rows that take the total past the rental are
  -- removed (the shortfall, if any, is paid just below)
  ids := array(
    select id from (
      select p.id, coalesce(b.total_value, 0) as total,
             sum(p.amount) over (partition by p.booking_id order by coalesce(p.transaction_date, p.created_at), p.id) as running
        from payments p join bookings b on b.id = p.booking_id
       where b.team_id = p_team and b.status = 'completed' and p.payment_status = 'completed'
         and coalesce(p.payment_type, '') not in ('fee', 'extension_fees') and coalesce(p.payment_type, '') not ilike 'security%'
         and p.stripe_payment_intent_id is null and p.stripe_charge_id is null and p.stripe_refund_id is null
         and not exists (select 1 from demo_kept k where k.id = b.id)) w
     where w.running > w.total + 0.005);
  perform demo_reset_log_rows(v_run, 'payments', ids, 'deleted:duplicate_payment');
  delete from payments where id = any(ids);
  summary := summary || jsonb_build_object('duplicate_payments_removed', cardinality(ids));

  -- every completed rental paid in full by the operator's own completed rows
  drop table if exists demo_paid;
  create temp table demo_paid on commit drop as
  select b.id, b.customer_id, b.created_at, b.start_date, b.end_date, coalesce(b.total_value, 0) as total,
         coalesce(sum(p.amount) filter (where p.payment_status = 'completed'
                                         and coalesce(p.payment_type, '') not in ('fee', 'extension_fees')
                                         and coalesce(p.payment_type, '') not ilike 'security%'), 0) as paid
    from bookings b left join payments p on p.booking_id = b.id
   where b.team_id = p_team and b.status = 'completed'
     and not exists (select 1 from demo_kept k where k.id = b.id)
   group by b.id;

  with ins as (
    insert into payments (booking_id, team_id, customer_id, user_id, amount, payment_type, payment_status,
                          payment_method, transaction_date, notes, created_at)
    select d.id, p_team, d.customer_id, v_team.owner_id, x.amount, x.ptype, 'completed', 'card', x.at, c_note, x.at
      from demo_paid d
      -- paid before pickup, like every rental here: the deposit at booking, the rest halfway to pickup
      cross join lateral (values
        (d.paid = 0, round(d.total * 0.3, 2), 'deposit', least(d.created_at, d.start_date)),
        (d.paid = 0, d.total - round(d.total * 0.3, 2), 'balance',
         least(d.created_at, d.start_date) + (d.start_date - least(d.created_at, d.start_date)) / 2),
        (d.paid > 0, d.total - d.paid, 'balance',
         least(d.created_at, d.start_date) + (d.start_date - least(d.created_at, d.start_date)) / 2)
      ) as x(want, amount, ptype, at)
     where d.total - d.paid > 0.005 and x.want and x.amount > 0.005
    returning id
  )
  select array_agg(id) into ids from ins;
  perform demo_reset_log_rows(v_run, 'payments', ids, 'generated:settle_completed', true);
  summary := summary || jsonb_build_object('settling_payments_added', coalesce(cardinality(ids), 0));

  ids := array(select b.id from bookings b
                where b.team_id = p_team and b.status = 'completed'
                  and (b.payment_status is distinct from 'paid' or coalesce(b.balance_due, 0) <> 0 or b.paid_at is null)
                  and not exists (select 1 from demo_kept k where k.id = b.id));
  perform demo_reset_log_rows(v_run, 'bookings', ids, 'marked_paid');
  update bookings set payment_status = 'paid', balance_due = 0, paid_at = coalesce(paid_at, start_date)
   where id = any(ids);

  ---------------------------------------------------------------------------------------------------------------
  -- 5. Today
  ---------------------------------------------------------------------------------------------------------------
  v_fleet := array(select id from vehicles
                    where team_id = p_team and archived_at is null and trashed_at is null
                      and coalesce(status, '') <> 'retired' and coalesce(current_rate, 0) >= 100
                    order by id);
  v_f := coalesce(cardinality(v_fleet), 0);
  -- the demo's renters: never a QA / test customer (one that stays because of a hands-off booking, say)
  v_cust := array(select id from customers c
                   where c.team_id = p_team and coalesce(c.customer_status, 'active') not in ('blacklisted', 'inactive')
                     and c.email is distinct from 'avery.collins@example.com'
                     and coalesce(c.full_name, '') !~* c_qa_name and coalesce(c.email, '') !~* c_qa_email
                   order by id);
  summary := summary || jsonb_build_object('fleet', v_f, 'customers', coalesce(cardinality(v_cust), 0));
  if v_f < 6 or coalesce(cardinality(v_cust), 0) = 0 then
    raise exception 'reset_demo_team: need at least 6 rentable cars and one customer (found % cars)', v_f;
  end if;
  v_out := round(v_u * v_f)::integer;

  -- Each car's free window around now: when its last rental before now ended, when its next one starts
  drop table if exists demo_window;
  create temp table demo_window on commit drop as
  select x as vehicle_id,
         (select max(b.end_date) from bookings b
           where b.vehicle_id = x and b.status = any(c_live) and b.start_date < p_now) as prev_end,
         (select min(b.start_date) from bookings b
           where b.vehicle_id = x and b.status = any(c_live) and b.start_date >= p_now) as next_start,
         demo_rand(x::text || ':' || v_today::text) as ord,
         false as used
    from unnest(v_fleet) x;
  -- a car already out on a rental this run did not plan (one a demo user added, say) is left alone and counts as out
  update demo_window set used = true where prev_end > p_now;
  get diagnostics v_busy_now = row_count;

  -- Today's plan, one role per car: start s (may slide later, up to s_max, to clear the car's last rental), end e
  drop table if exists demo_roles;
  create temp table demo_roles (seq integer, role text, s timestamptz, e timestamptz, s_max timestamptz, src text) on commit drop;
  -- the late return: out four days, due back yesterday at 6 pm
  insert into demo_roles values (1, 'late_return', demo_reset_local_ts(v_today - 4, 10, v_tz),
    demo_reset_local_ts(v_today - 1, 18, v_tz), demo_reset_local_ts(v_today - 3, 10, v_tz), 'direct');
  -- the overdue balance: picked up two days ago, back in two days
  insert into demo_roles values (2, 'overdue_balance', demo_reset_local_ts(v_today - 2, 11, v_tz),
    demo_reset_local_ts(v_today + 2, 17, v_tz), p_now - interval '2 hours', 'website');
  -- returns today: one back this morning (once the morning has passed), the rest due later today
  v_i := 0;
  while v_i < v_returns loop
    v_len := 2 + floor(demo_rand(v_today::text || ':ret:len:' || v_i) * 4)::integer;
    if v_i = 0 and v_hour >= 10.5 then
      v_e := demo_reset_local_ts(v_today, 9.5, v_tz);
      v_seed := 'returned_today';
    else
      v_e := least(demo_reset_local_ts(v_today, greatest(ceil(v_hour) + 1, 11)
                                                 + 3 * (v_i - case when v_hour >= 10.5 then 1 else 0 end), v_tz),
                   v_day1 - interval '20 minutes');
      if v_e <= p_now then v_e := least(p_now + interval '30 minutes', v_day1 - interval '5 minutes'); end if;
      v_seed := 'return_today';
    end if;
    insert into demo_roles values (10 + v_i, v_seed, demo_reset_local_ts(v_today - v_len, 10, v_tz), v_e,
                                   v_e - interval '44 hours', 'direct');
    v_i := v_i + 1;
  end loop;
  -- pickups today: one already out this morning (once the morning has passed), the rest later today
  v_i := 0;
  while v_i < v_pickups loop
    v_len := 2 + floor(demo_rand(v_today::text || ':pick:len:' || v_i) * 4)::integer;
    v_e := demo_reset_local_ts(v_today + v_len, 10 + floor(demo_rand(v_today::text || ':pick:h:' || v_i) * 8)::integer, v_tz);
    if (v_i = 0 and v_hour >= 9.5) or v_hour >= 17.5 then
      v_s := demo_reset_local_ts(v_today, least(9 + 3 * v_i, floor(v_hour) - 0.5), v_tz);
      insert into demo_roles values (20 + v_i, 'picked_up_today', v_s, v_e, p_now - interval '15 minutes', 'website');
    else
      v_s := demo_reset_local_ts(v_today, least(greatest(ceil(v_hour) + 1, 11)
                                                + 2.5 * (v_i - case when v_hour >= 9.5 then 1 else 0 end), 19), v_tz);
      insert into demo_roles values (20 + v_i, 'pickup_today', v_s, v_e, v_s, 'website');
    end if;
    v_i := v_i + 1;
  end loop;
  -- the rest of the cars out now: picked up 1–5 days ago, back 1–6 days from now (never today)
  n := greatest(v_out - v_busy_now
                - (select count(*) from demo_roles where role in ('late_return', 'overdue_balance', 'return_today', 'picked_up_today'))::integer,
                0);
  n := least(n, v_f - v_busy_now - (select count(*) from demo_roles)::integer - 2);
  v_i := 0;
  while v_i < n loop
    v_seed := v_today::text || ':out:' || v_i;
    v_h := demo_rand(v_seed || ':src');
    insert into demo_roles values (100 + v_i, 'out',
      demo_reset_local_ts(v_today - 1 - floor(demo_rand(v_seed || ':s') * 5)::integer, 9 + floor(demo_rand(v_seed || ':sh') * 5)::integer, v_tz),
      demo_reset_local_ts(v_today + 1 + floor(demo_rand(v_seed || ':e') * 6)::integer, 10 + floor(demo_rand(v_seed || ':eh') * 9)::integer, v_tz),
      p_now - interval '1 hour',
      case when v_h < v_mkt then 'marketplace' when v_h < v_mkt + 0.45 then 'direct'
           when v_h < v_mkt + 0.65 then 'website' when v_h < v_mkt + 0.8 then 'referral' else 'turo' end);
    v_i := v_i + 1;
  end loop;
  -- the waiting marketplace request: pickup in a week, sent three hours ago
  insert into demo_roles values (900, 'request', demo_reset_local_ts(v_today + 7, 11, v_tz),
    demo_reset_local_ts(v_today + 10, 11, v_tz), demo_reset_local_ts(v_today + 7, 11, v_tz), 'marketplace');

  for r in select * from demo_roles order by seq loop
    select w.vehicle_id, greatest(r.s, coalesce(w.prev_end + interval '4 hours', r.s)) as s
      into g
      from demo_window w
     where not w.used
       and greatest(r.s, coalesce(w.prev_end + interval '4 hours', r.s)) <= r.s_max
       and r.e - greatest(r.s, coalesce(w.prev_end + interval '4 hours', r.s)) >= interval '20 hours'
       and (w.next_start is null or r.e <= w.next_start - interval '4 hours')
     order by w.ord
     limit 1;
    if not found then
      missing := array_append(missing, r.role);
      continue;
    end if;
    update demo_window set used = true where vehicle_id = g.vehicle_id;
    if r.role = 'request' then
      select id into v_id from customers where team_id = p_team and email = 'avery.collins@example.com';
      if v_id is null then
        insert into customers (team_id, user_id, full_name, email, phone, customer_status, notes, created_at)
        values (p_team, v_team.owner_id, 'Avery Collins', 'avery.collins@example.com', '(555) 010-0142', 'active',
                'First booking through Drive Exotiq', p_now - interval '3 hours')
        returning id into v_id;
        perform demo_reset_log_rows(v_run, 'customers', array[v_id], 'generated:request_customer', true);
      end if;
      v_created := p_now - interval '3 hours';
      v_req_car := g.vehicle_id;
    else
      v_id := v_cust[1 + floor(demo_rand(g.vehicle_id::text || ':' || v_today::text || ':c') * cardinality(v_cust))::integer];
      v_created := least(g.s - (1 + 44 * power(demo_rand(g.vehicle_id::text || ':' || v_today::text || ':lead'), 2)) * interval '1 day',
                         p_now - interval '1 hour');
    end if;
    perform demo_reset_add_booking(v_run, p_team, v_team.owner_id, g.vehicle_id, v_id, g.s, r.e, v_created, p_now,
                                   r.src, r.role);
  end loop;

  -- the car with maintenance due tomorrow: in the lot today, nothing booked tomorrow
  select w.vehicle_id into v_maint_car from demo_window w
   where not w.used and (w.prev_end is null or w.prev_end <= p_now)
     and (w.next_start is null or w.next_start >= v_day1 + interval '1 day')
   order by w.ord limit 1;
  summary := summary || jsonb_build_object('out_before_plan', v_busy_now,
                                           'planned_today', (select jsonb_object_agg(role, k) from (select role, count(*) k from demo_roles group by role) x));

  ---------------------------------------------------------------------------------------------------------------
  -- 6. History and the weeks ahead, around what is booked
  ---------------------------------------------------------------------------------------------------------------
  foreach v_car in array v_fleet loop
    select current_rate into v_rate from vehicles where id = v_car;
    v_ucar := least(greatest(v_u + (demo_rand(v_car::text || ':u') - 0.5) * 0.2
                             - case when v_rate > 3000 then 0.25 when v_rate > 2000 then 0.1 else 0 end, 0.2), 0.85);
    -- history in three blocks, then the weeks ahead (only what would already be booked by now is kept, so the
    -- books thin out further ahead, as real ones do)
    for g in select * from (values
               (1, v_day0 - v_hist * interval '1 day', v_day0 - (v_hist * 2 / 3) * interval '1 day'),
               (2, v_day0 - (v_hist * 2 / 3) * interval '1 day', v_day0 - (v_hist / 3) * interval '1 day'),
               (3, v_day0 - (v_hist / 3) * interval '1 day', v_day0),
               (4, v_day1 + case when v_car = v_maint_car then interval '1 day' else interval '0' end,
                   v_day0 + v_horizon * interval '1 day')
             ) as x(blk, a, z) loop
      v_a := g.a;
      v_z := g.z;
      continue when v_z <= v_a;
      -- how much of the block is already booked
      select coalesce(sum(extract(epoch from least(b.end_date, v_z) - greatest(b.start_date, v_a))), 0)
             / extract(epoch from v_z - v_a)
        into v_busy
        from bookings b
       where b.vehicle_id = v_car and b.status = any(c_live) and b.start_date < v_z and b.end_date > v_a;
      -- the fill comes out under its rate (rentals that do not fit before the next one are dropped), hence 1.35
      v_fill := least(greatest((v_ucar - v_busy) / greatest(1 - v_busy, 0.05) * 1.35, 0), 0.95);
      continue when v_fill < 0.05;

      -- walk the gaps between bookings
      v_t := v_a;
      for r in select b.start_date, b.end_date from bookings b
                where b.vehicle_id = v_car and b.status = any(c_live) and b.start_date < v_z and b.end_date > v_a
               union all select v_z, v_z
                order by 1 loop
        -- fill [v_t, r.start_date)
        n := 0;
        loop
          v_seed := v_car::text || ':' || g.blk || ':' || (v_t at time zone v_tz)::date::text || ':' || n;
          v_len := c_lengths[1 + floor(demo_rand(v_seed || ':len') * 10)::integer];
          v_idle := v_len * (1 - v_fill) / v_fill * (0.3 + 1.4 * demo_rand(v_seed || ':idle'));
          v_s := demo_reset_local_ts(((v_t + v_idle * interval '1 day') at time zone v_tz)::date,
                                     9 + floor(demo_rand(v_seed || ':sh') * 5)::integer, v_tz);
          if v_s < v_t + interval '4 hours' then v_s := v_s + interval '1 day'; end if;
          v_e := demo_reset_local_ts((v_s at time zone v_tz)::date + v_len,
                                     9 + floor(demo_rand(v_seed || ':eh') * 10)::integer, v_tz);
          if v_e > r.start_date - interval '4 hours' then
            -- shorten to fit, at least two days
            v_e := demo_reset_local_ts(((r.start_date - interval '5 hours') at time zone v_tz)::date,
                                       least(9 + floor(demo_rand(v_seed || ':eh') * 10)::integer,
                                             extract(hour from (r.start_date - interval '5 hours') at time zone v_tz)), v_tz);
            exit when v_e - v_s < interval '44 hours';
          end if;
          exit when v_s >= v_z or v_e > v_z or v_s < v_a;
          -- nothing planned here starts or ends today (today is planned above)
          exit when g.blk <= 3 and v_e >= v_day0;
          v_h := demo_rand(v_seed || ':src');
          v_src := case when v_h < v_mkt then 'marketplace' when v_h < v_mkt + 0.45 then 'direct'
                        when v_h < v_mkt + 0.65 then 'website' when v_h < v_mkt + 0.8 then 'referral' else 'turo' end;
          -- booked 1–45 days ahead, most within two weeks
          v_created := v_s - (1 + 44 * power(demo_rand(v_seed || ':lead'), 2)) * interval '1 day';
          -- a rental ahead that would not be booked yet stays open
          if v_created <= p_now - interval '30 minutes' then
            perform demo_reset_add_booking(v_run, p_team, v_team.owner_id, v_car,
              v_cust[1 + floor(demo_rand(v_seed || ':c') * cardinality(v_cust))::integer],
              v_s, v_e, v_created, p_now, v_src, case when g.blk >= 4 then 'future' else 'history' end);
          end if;
          v_t := v_e + interval '4 hours';
          n := n + 1;
          exit when n >= 60;
        end loop;
        v_t := greatest(v_t, r.end_date + interval '4 hours');
      end loop;
    end loop;
  end loop;

  -- completed rentals on partner cars get their partner payout (the trigger runs on update, not insert)
  ids := array(select b.id from bookings b join vehicles v on v.id = b.vehicle_id
                where b.team_id = p_team and b.status = 'completed' and v.ownership_type = 'partnered'
                  and not exists (select 1 from partner_payouts p where p.booking_id = b.id)
                  and not exists (select 1 from demo_kept k where k.id = b.id));
  update bookings set status = status where id = any(ids);
  ids := array(select p.id from partner_payouts p where p.team_id = p_team and not (p.id = any(v_payouts_before)));
  perform demo_reset_log_rows(v_run, 'partner_payouts', ids, 'generated:partner_payout', true);
  summary := summary || jsonb_build_object('partner_payouts_created', cardinality(ids));
  -- rentals returned over 14 days ago have been paid out (demo record, no transfer)
  ids := array(select p.id from partner_payouts p join bookings b on b.id = p.booking_id
                where p.team_id = p_team and p.status in ('pending', 'scheduled') and b.status = 'completed'
                  and b.end_date < p_now - interval '14 days'
                  and not exists (select 1 from demo_kept k where k.id = b.id));
  perform demo_reset_log_rows(v_run, 'partner_payouts', ids, 'payout_marked_paid');
  update partner_payouts p
     set status = 'paid', paid_at = least(b.end_date + interval '7 days', p_now),
         payout_method = coalesce(p.payout_method, 'bank_transfer'),
         payout_reference = coalesce(p.payout_reference, 'Demo record — no transfer')
    from bookings b
   where b.id = p.booking_id and p.id = any(ids);
  -- "review this payout" flags: seeded payouts whose figures disagree with their booking (the payout trigger also
  -- raises one when this run closes such a booking). Not one of the demo's red flags; cleared.
  update partner_payouts p set reconcile_flag = false, reconcile_note = null
   where p.team_id = p_team and p.reconcile_flag
     and not exists (select 1 from demo_kept k where k.id = p.booking_id);
  -- payouts on rentals that did not happen are void
  ids := array(select p.id from partner_payouts p join bookings b on b.id = p.booking_id
                where p.team_id = p_team and p.status in ('pending', 'scheduled') and b.status <> 'completed'
                  and not exists (select 1 from demo_kept k where k.id = b.id));
  perform demo_reset_log_rows(v_run, 'partner_payouts', ids, 'payout_voided');
  update partner_payouts set status = 'voided', voided_at = p_now, void_reason = coalesce(void_reason, 'Booking cancelled')
   where id = any(ids);

  ---------------------------------------------------------------------------------------------------------------
  -- 7–8. Tasks, work orders, maintenance, documents, claims: five red flags, nothing else overdue
  ---------------------------------------------------------------------------------------------------------------
  -- old open tasks are done
  ids := array(select id from vehicle_tasks where team_id = p_team and status in ('pending', 'in_progress'));
  perform demo_reset_log_rows(v_run, 'vehicle_tasks', ids, 'task_completed');
  update vehicle_tasks set status = 'completed', completed_at = least(coalesce(due_at, created_at, p_now), p_now)
   where id = any(ids);
  -- today's prep (before each pickup still to come) and check-in (after each return still to come)
  with ins as (
    insert into vehicle_tasks (vehicle_id, team_id, location_id, created_by, task_type, priority, status, title, due_at, created_at)
    select b.vehicle_id, p_team, v.location_id, v_team.owner_id,
           case when b.start_date > p_now then 'detail' else 'check_in' end, 'normal', 'pending',
           case when b.start_date > p_now then 'Detail and fuel before pickup — ' || coalesce(v.name, 'vehicle')
                else 'Check-in inspection — ' || coalesce(v.name, 'vehicle') end,
           case when b.start_date > p_now then greatest(b.start_date - interval '1 hour', p_now + interval '20 minutes')
                else b.end_date + interval '1 hour' end,
           p_now - interval '2 hours'
      from bookings b join vehicles v on v.id = b.vehicle_id
     where b.team_id = p_team and b.status in ('confirmed', 'active')
       and ((b.start_date > p_now and b.start_date < v_day1) or (b.end_date > p_now and b.end_date < v_day1))
       and not exists (select 1 from demo_kept k where k.id = b.id)
    returning id
  )
  select array_agg(id) into ids from ins;
  perform demo_reset_log_rows(v_run, 'vehicle_tasks', ids, 'generated:task_today', true);
  summary := summary || jsonb_build_object('tasks_today', coalesce(cardinality(ids), 0));

  -- work orders: done, cars back in rotation
  ids := array(select id from work_orders where team_id = p_team and status = any(c_active_wo));
  perform demo_reset_log_rows(v_run, 'work_orders', ids, 'work_order_completed');
  update work_orders set status = 'completed', out_of_rotation = false,
                         completed_at = least(coalesce(due_at, created_at + interval '3 days', p_now), p_now),
                         resolution_summary = coalesce(resolution_summary, 'Completed')
   where id = any(ids);
  -- a car's status follows its own bookings (a test car's too: booked while one of its rentals is out)
  ids := array(select v.id from vehicles v
                where v.team_id = p_team and v.status in ('maintenance', 'booked')
                  and not (v.status = 'booked' and (v.id = any(v_fleet) or v.id = any(v_test))
                           and exists (select 1 from bookings b where b.vehicle_id = v.id and b.status = 'active')));
  perform demo_reset_log_rows(v_run, 'vehicles', ids, 'vehicle_status_reset');
  update vehicles set status = 'available' where id = any(ids);
  ids := array(select v.id from vehicles v
                where v.team_id = p_team and (v.id = any(v_fleet) or v.id = any(v_test)) and v.status is distinct from 'booked'
                  and coalesce(v.status, '') not in ('retired', 'sold')
                  and exists (select 1 from bookings b where b.vehicle_id = v.id and b.status = 'active'));
  perform demo_reset_log_rows(v_run, 'vehicles', ids, 'vehicle_out');
  update vehicles set status = 'booked' where id = any(ids);

  -- maintenance: old schedules done; one due tomorrow morning
  ids := array(select id from maintenance_schedules where team_id = p_team and coalesce(status, '') <> 'completed');
  perform demo_reset_log_rows(v_run, 'maintenance_schedules', ids, 'maintenance_completed');
  update maintenance_schedules set status = 'completed', completed_at = least(scheduled_date, p_now),
                                   last_completed_at = least(scheduled_date, p_now)
   where id = any(ids);
  if v_maint_car is not null then
    insert into maintenance_schedules (vehicle_id, team_id, user_id, location_id, maintenance_type, scheduled_date,
                                       estimated_cost, status, notes, created_at)
    select v.id, p_team, v_team.owner_id, v.location_id, 'Oil change and multi-point inspection',
           demo_reset_local_ts(v_today + 1, 9, v_tz), 650, 'scheduled', 'Due at the service interval', p_now - interval '6 days'
      from vehicles v where v.id = v_maint_car
    returning id into v_id;
    perform demo_reset_log_rows(v_run, 'maintenance_schedules', array[v_id], 'generated:maintenance_due', true);
  else
    missing := array_append(missing, 'maintenance due');
  end if;

  -- documents: nothing expired or expiring, then one vehicle insurance policy expiring in 12 days
  ids := array(select id from documents where team_id = p_team and expires_at is not null
                  and (expires_at <= p_now + interval '60 days' or status <> 'active'));
  perform demo_reset_log_rows(v_run, 'documents', ids, 'document_renewed');
  update documents
     set expires_at = case when expires_at <= p_now + interval '60 days'
                           then expires_at + (ceil(extract(epoch from (p_now + interval '60 days') - expires_at) / (365.25 * 86400)))::integer * interval '1 year'
                           else expires_at end,
         status = 'active'
   where id = any(ids);
  select d.id into v_id from documents d
   where d.team_id = p_team and d.type = 'insurance' and d.vehicle_id = any(v_fleet)
   order by d.expires_at nulls last, d.id limit 1;
  if v_id is not null then
    perform demo_reset_log_rows(v_run, 'documents', array[v_id], 'insurance_expiring');
    update documents set expires_at = demo_reset_local_ts(v_today + 12, 17, v_tz), status = 'expiring' where id = v_id;
  else
    missing := array_append(missing, 'vehicle insurance document');
  end if;
  -- customers' own licence and insurance dates: none expiring in the next 30 days
  ids := array(select id from customers where team_id = p_team
                  and (license_expiry < (p_now + interval '30 days')::date or insurance_expiry < (p_now + interval '30 days')::date));
  perform demo_reset_log_rows(v_run, 'customers', ids, 'customer_documents_renewed');
  update customers
     set license_expiry = case when license_expiry < (p_now + interval '30 days')::date then (p_now + interval '2 years')::date else license_expiry end,
         insurance_expiry = case when insurance_expiry < (p_now + interval '30 days')::date then (p_now + interval '1 year')::date else insurance_expiry end
   where id = any(ids);

  -- damage claims: resolved
  ids := array(select id from damage_claims where team_id = p_team and coalesce(claim_status, '') not in ('resolved', 'closed', 'denied'));
  perform demo_reset_log_rows(v_run, 'damage_claims', ids, 'claim_resolved');
  update damage_claims set claim_status = 'resolved', resolved_date = least(coalesce(reported_date, created_at) + interval '10 days', p_now),
                           resolution_notes = coalesce(resolution_notes, 'Repaired; covered by the renter''s deposit')
   where id = any(ids);

  ---------------------------------------------------------------------------------------------------------------
  -- Totals and clean-up
  ---------------------------------------------------------------------------------------------------------------
  update vehicles v
     set revenue = coalesce((select sum(b.total_value) from bookings b where b.vehicle_id = v.id and b.status = 'completed'), 0),
         utilization = coalesce((
           select round(100 * sum(extract(epoch from least(b.end_date, p_now) - greatest(b.start_date, p_now - interval '30 days')))
                        / extract(epoch from interval '30 days'))::integer
             from bookings b
            where b.vehicle_id = v.id and b.status in ('active', 'completed')
              and b.start_date < p_now and b.end_date > p_now - interval '30 days'), 0)
   where v.team_id = p_team and not (v.id = any(v_test));

  -- expenses the completed work orders and maintenance logged (for undo)
  ids := array(select e.id from vehicle_expenses e where e.team_id = p_team and not (e.id = any(v_expenses_before)));
  perform demo_reset_log_rows(v_run, 'vehicle_expenses', ids, 'generated:expense_logged', true);

  -- the status/payment triggers post an in-app notice per row for every team member; drop the ones this run made
  delete from notifications
   where xmin = pg_current_xact_id()::xid
     and user_id in (select user_id from team_members where team_id = p_team);
  get diagnostics n = row_count;

  summary := summary || jsonb_build_object(
    'notifications_removed', n,
    'generated_bookings', (select count(*) from demo_refresh_log where run_id = v_run and table_name = 'bookings' and action like 'generated:%'),
    'generated_payments', (select count(*) from demo_refresh_log where run_id = v_run and table_name = 'payments' and action like 'generated:%'),
    'missing', to_jsonb(missing));
  return summary;
end
$fn$;

---------------------------------------------------------------------------------------------------------------------
-- The tick: what is due happens (cheap; for a schedule between resets)
---------------------------------------------------------------------------------------------------------------------

create or replace function public.tick_demo_team(p_team uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_run uuid := gen_random_uuid();
  v_late uuid;
  v_kept uuid[];
  ids uuid[];
  n_out integer;
  n_back integer;
  n_tasks integer;
  n integer;
begin
  if not public.demo_reset_caller_allowed() then
    raise exception 'tick_demo_team: only a super admin can run it' using errcode = '42501';
  end if;
  if not exists (select 1 from demo_reset_teams where team_id = p_team and enabled) then
    raise exception 'tick_demo_team: team % is not listed (enabled) in demo_reset_teams', p_team using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('reset_demo_team:' || p_team::text));
  perform set_config('demo.reset_team', p_team::text, true);
  delete from demo_refresh_log where team_id = p_team and action like 'tick_%' and run_at < p_now - interval '7 days';

  -- the planted late return stays late
  select l.row_id into v_late from demo_refresh_log l join bookings b on b.id = l.row_id
   where l.table_name = 'bookings' and l.action = 'generated:late_return' and l.before is null
     and b.team_id = p_team and b.status = 'active'
   order by l.run_at desc limit 1;

  -- hands off: the test cars' bookings and any booking with a Stripe id
  v_kept := array(select k.id from demo_reset_kept_bookings(p_team) k);

  -- pickups whose time has come: picked up
  ids := array(select id from bookings where team_id = p_team and status = 'confirmed'
                  and start_date <= p_now and end_date > p_now and not (id = any(v_kept)));
  perform demo_reset_log_rows(v_run, 'bookings', ids, 'tick_picked_up');
  update bookings set status = 'active' where id = any(ids);
  n_out := cardinality(ids);

  -- returns more than 30 minutes past due (not the planted late one): back, and paid
  ids := array(select id from bookings where team_id = p_team and status = 'active'
                  and end_date < p_now - interval '30 minutes' and id is distinct from v_late
                  and coalesce(balance_due, 0) = 0 and not (id = any(v_kept)));
  perform demo_reset_log_rows(v_run, 'bookings', ids, 'tick_returned');
  update bookings set status = 'completed' where id = any(ids);
  n_back := cardinality(ids);

  -- today's prep and check-in tasks are done once their time has passed
  ids := array(select id from vehicle_tasks where team_id = p_team and status in ('pending', 'in_progress')
                  and due_at < p_now - interval '15 minutes');
  perform demo_reset_log_rows(v_run, 'vehicle_tasks', ids, 'tick_task_done');
  update vehicle_tasks set status = 'completed', completed_at = due_at where id = any(ids);
  n_tasks := cardinality(ids);

  -- a car's status follows its bookings (logged, so the undo puts it back)
  ids := array(select v.id from vehicles v
                where v.team_id = p_team and v.status in ('available', 'booked')
                  and v.status is distinct from case when exists (select 1 from bookings b where b.vehicle_id = v.id and b.status = 'active')
                                                     then 'booked' else 'available' end);
  perform demo_reset_log_rows(v_run, 'vehicles', ids, 'tick_vehicle_status');
  update vehicles v set status = case when exists (select 1 from bookings b where b.vehicle_id = v.id and b.status = 'active')
                                      then 'booked' else 'available' end
   where v.id = any(ids);

  delete from notifications
   where xmin = pg_current_xact_id()::xid
     and user_id in (select user_id from team_members where team_id = p_team);
  get diagnostics n = row_count;
  return jsonb_build_object('run_id', v_run, 'ran_at', p_now, 'picked_up', n_out, 'returned', n_back,
                            'tasks_done', n_tasks, 'notifications_removed', n);
end
$fn$;

---------------------------------------------------------------------------------------------------------------------
-- Privileges
---------------------------------------------------------------------------------------------------------------------

revoke all on function public.demo_reset_caller_allowed() from public, anon, authenticated;
revoke all on function public.demo_reset_kept_bookings(uuid) from public, anon, authenticated;
revoke all on function public.demo_rand(text) from public, anon, authenticated;
revoke all on function public.demo_reset_local_ts(date, numeric, text) from public, anon, authenticated;
revoke all on function public.demo_reset_log_rows(uuid, text, uuid[], text, boolean) from public, anon, authenticated;
revoke all on function public.demo_reset_add_booking(uuid, uuid, uuid, uuid, uuid, timestamptz, timestamptz, timestamptz, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.reset_demo_team(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.tick_demo_team(uuid, timestamptz) from public, anon, authenticated;
-- signed-in callers are refused inside unless they are a super admin
grant execute on function public.reset_demo_team(uuid, timestamptz) to authenticated, service_role;
grant execute on function public.tick_demo_team(uuid, timestamptz) to authenticated, service_role;
grant execute on function public.demo_reset_caller_allowed() to service_role;
grant execute on function public.demo_reset_kept_bookings(uuid) to service_role;
grant execute on function public.demo_rand(text) to service_role;
grant execute on function public.demo_reset_local_ts(date, numeric, text) to service_role;
grant execute on function public.demo_reset_log_rows(uuid, text, uuid[], text, boolean) to service_role;
grant execute on function public.demo_reset_add_booking(uuid, uuid, uuid, uuid, uuid, timestamptz, timestamptz, timestamptz, timestamptz, text, text) to service_role;
