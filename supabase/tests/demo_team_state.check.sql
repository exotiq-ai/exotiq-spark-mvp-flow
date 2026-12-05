-- Read-only check of every listed demo team after `select public.reset_demo_team(<team>)` (and while the tick runs):
-- the target profile, by the app's own rules (src/lib/fleetMetrics.ts, src/lib/outstandingBalances.ts,
-- src/hooks/useDailyBrief.ts). Changes nothing; the teams come from public.demo_reset_teams.
--   psql ... -f supabase/tests/demo_team_state.check.sql
-- The state is checked as of now(), or as of the time in the setting demo.check_at (for testing a run at another
-- hour: set demo.check_at to the time given to reset_demo_team / tick_demo_team).
-- A booking request someone places on the team between resets (a staff test of the booking flow) is listed, not
-- counted, while its pickup is still ahead: the reset leaves it alone too.
do $$
declare
  t record;
  tz text;
  now_ts timestamptz := coalesce(nullif(current_setting('demo.check_at', true), '')::timestamptz, now());
  d0 timestamptz;
  d1 timestamptz;
  fleet integer;
  n integer;
  x numeric;
  checked integer := 0;
  test_cars uuid[];
  kept uuid[];
  staff_tests uuid[];
  last_run timestamptz;
begin
  for t in select r.team_id, r.settings from public.demo_reset_teams r where r.enabled loop
    select coalesce(nullif(timezone, ''), 'America/Phoenix') into tz from public.teams where id = t.team_id;
    d0 := (now_ts at time zone tz)::date::timestamp at time zone tz;
    d1 := d0 + interval '1 day';
    select count(*) into fleet from public.vehicles
     where team_id = t.team_id and archived_at is null and trashed_at is null and coalesce(status, '') <> 'retired'
       and coalesce(current_rate, 0) >= 100;
    assert fleet >= 6, format('team %s: at least 6 rentable cars (found %s)', t.team_id, fleet);
    -- the team's test cars (rented under 100 a day) are not part of the demo, and the reset keeps its hands off their
    -- bookings and off any booking with a Stripe id (demo_reset_kept_bookings): those are not counted here
    test_cars := array(select id from public.vehicles where team_id = t.team_id and coalesce(current_rate, 0) < 100);
    kept := array(select k.id from public.demo_reset_kept_bookings(t.team_id) k);
    -- what the latest reset (and the ticks since) did to them: only the canary's went, stale ones were cancelled
    -- with no money, and paid Stripe-linked ones that ended while confirmed were marked completed (status only)
    select max(l.run_at) into last_run from public.demo_refresh_log l
     where l.team_id = t.team_id and l.action not like 'tick_%';
    select count(*) into n from public.demo_refresh_log l
     where l.team_id = t.team_id and l.run_at >= last_run and l.table_name = 'bookings' and l.row_id = any(kept)
       and l.action not in ('test_car_rental_closed', 'stale_request_cancelled', 'paid_test_completed');
    assert n = 0, format('hands-off bookings were changed by a reset (found %s log rows)', n);
    select count(*) into n from public.demo_refresh_log l join public.payments p on p.id = l.row_id
     where l.team_id = t.team_id and l.run_at >= last_run and l.table_name = 'payments' and p.booking_id = any(kept);
    assert n = 0, format('payments of hands-off bookings were changed by a reset (found %s log rows)', n);
    select count(*) into n from public.demo_refresh_log l join public.bookings b on b.id = l.row_id
     where l.team_id = t.team_id and l.run_at >= last_run and l.table_name = 'bookings' and l.action = 'paid_test_completed'
       and (to_jsonb(b) - 'status' - 'updated_at') is distinct from (l.before - 'status' - 'updated_at');
    assert n = 0, format('a paid test marked completed changed in more than its status (found %s)', n);
    select count(*) into n from public.demo_refresh_log l
     where l.team_id = t.team_id and l.run_at >= last_run and l.table_name = 'payments' and l.before is not null
       and (l.before ->> 'stripe_payment_intent_id' is not null or l.before ->> 'stripe_charge_id' is not null
            or l.before ->> 'stripe_refund_id' is not null);
    assert n = 0, format('payments with a Stripe id were changed or removed by a reset (found %s log rows)', n);
    -- hands-off bookings the app still shows (a test in progress, a paid test that was never closed): not the
    -- reset's to change; listed for the reader
    select count(*) into n from public.bookings
     where id = any(kept) and (status in ('pending', 'pending_payment', 'pending_documents', 'requested')
                               or (status in ('confirmed', 'active') and end_date < now_ts));
    if n > 0 then
      raise notice 'team %: % hands-off booking(s) still show in the app (test car or Stripe id; left as they are)', t.team_id, n;
    end if;
    -- a booking request someone placed on the demo team (a staff test of the booking flow, not paid yet, so no
    -- Stripe id): no reset made it and its pickup has not come, so the reset leaves it alone like any test in
    -- progress (it cancels a request only once the pickup has passed). Not counted below; listed for the reader.
    staff_tests := array(select b.id from public.bookings b
                          where b.team_id = t.team_id and b.status in ('pending', 'pending_payment', 'requested', 'pending_documents')
                            and b.start_date >= now_ts and not (b.id = any(kept))
                            and not exists (select 1 from public.demo_refresh_log l
                                             where l.table_name = 'bookings' and l.row_id = b.id and l.action like 'generated:%'));
    if cardinality(staff_tests) > 0 then
      raise notice 'team %: % booking request(s) not made by a reset and not due yet (a staff test; left as they are, not counted)',
        t.team_id, cardinality(staff_tests);
    end if;
    kept := kept || staff_tests;

    -- the five red flags, exactly
    select count(*) into n from public.bookings where team_id = t.team_id and status = 'active' and end_date < now_ts and not (id = any(kept));
    assert n = 1, format('one late return (found %s)', n);
    select count(*) into n from public.bookings b
     where b.team_id = t.team_id and b.status in ('pending', 'pending_payment', 'confirmed', 'active') and not (b.id = any(kept))
       and not (b.booking_source = 'marketplace'
                and (b.operator_payment_intent_id is not null or b.exotiq_payment_intent_id is not null or b.paid_at is not null))
       and coalesce((select sum(p.amount) from public.payments p
                      where p.booking_id = b.id and p.payment_status = 'completed'
                        and coalesce(p.payment_type, '') not in ('fee', 'extension_fees')), 0) < b.total_value - 0.01;
    assert n = 1, format('one balance outstanding (found %s)', n);
    select count(*) into n from public.bookings b
     where b.team_id = t.team_id and b.status = 'active' and b.start_date < now_ts and coalesce(b.balance_due, 0) > 0 and not (b.id = any(kept))
       and not exists (select 1 from public.payments p where p.booking_id = b.id and p.payment_type = 'deposit'
                         and p.payment_status = 'completed');
    assert n = 1, format('that balance is overdue: the car is out and nothing was paid (found %s)', n);
    select count(*) into n from public.documents where team_id = t.team_id and expires_at between now_ts and now_ts + interval '30 days';
    assert n = 1, format('one Vault document expiring in 30 days (found %s)', n);
    select count(*) into n from public.documents
     where team_id = t.team_id and type = 'insurance' and vehicle_id is not null and expires_at between now_ts and now_ts + interval '30 days';
    assert n = 1, format('and it is a vehicle insurance policy (found %s)', n);
    select count(*) into n from public.maintenance_schedules where team_id = t.team_id and status in ('scheduled', 'in_progress');
    assert n = 1, format('one maintenance due (found %s)', n);
    select count(*) into n from public.bookings where team_id = t.team_id and status = 'requested' and not (id = any(kept));
    assert n = 1, format('one booking request waiting (found %s)', n);

    -- nothing else
    select count(*) into n from public.bookings where team_id = t.team_id and status = 'confirmed' and end_date < now_ts and not (id = any(kept));
    assert n = 0, format('no booking never picked up (found %s)', n);
    select count(*) into n from public.bookings where team_id = t.team_id and status in ('pending', 'pending_documents', 'pending_payment') and not (id = any(kept));
    assert n = 0, format('no booking waiting to be confirmed (found %s)', n);
    select count(*) into n from public.vehicle_tasks where team_id = t.team_id and status in ('pending', 'in_progress') and due_at < now_ts;
    assert n = 0, format('no overdue task (found %s)', n);
    select count(*) into n from public.work_orders
     where team_id = t.team_id and status in ('new', 'triaged', 'scheduled', 'in_progress', 'blocked_parts', 'blocked_vendor', 'qa_review');
    assert n = 0, format('no open work order (found %s)', n);
    select count(*) into n from public.documents where team_id = t.team_id and expires_at < now_ts;
    assert n = 0, format('no expired document (found %s)', n);
    select count(*) into n from public.customers
     where team_id = t.team_id and (license_expiry between now_ts::date and (now_ts + interval '7 days')::date
                                    or insurance_expiry between now_ts::date and (now_ts + interval '7 days')::date);
    assert n = 0, format('no renter document expiring this week (found %s)', n);
    select count(*) into n from public.damage_claims where team_id = t.team_id and claim_status = 'open';
    assert n = 0, format('no open damage claim (found %s)', n);
    select count(*) into n from public.partner_payouts where team_id = t.team_id and reconcile_flag;
    assert n = 0, format('no partner payout flagged for review (found %s)', n);
    select count(*) into n from public.customers
     where team_id = t.team_id and full_name ~* '\m(qa|e2e|smoke|redteam|test|verify|dummy|canary)\M'
       and not exists (select 1 from public.bookings b where b.customer_id = customers.id and b.id = any(kept));
    assert n = 0, format('no QA / test customers, but those of hands-off bookings (found %s)', n);

    -- today
    select count(*) into n from public.bookings
     where team_id = t.team_id and status in ('confirmed', 'pending', 'active') and start_date >= d0 and start_date < d1 and not (id = any(kept));
    assert n between 2 and 4, format('2–4 pickups today (found %s)', n);
    select count(*) into n from public.bookings
     where team_id = t.team_id and status in ('confirmed', 'active', 'completed') and end_date >= d0 and end_date < d1 and not (id = any(kept));
    assert n between 2 and 4, format('2–4 returns today (found %s)', n);
    select count(distinct vehicle_id) into n from public.bookings
     where team_id = t.team_id and status = 'active' and vehicle_id is not null and not (id = any(kept));
    assert n between round(fleet * 0.45) and round(fleet * 0.8), format('45–80%% of the fleet out (found %s of %s)', n, fleet);

    -- a busy, paid business
    select round(100 * sum(extract(epoch from least(b.end_date, now_ts) - greatest(b.start_date, now_ts - interval '30 days')))
                 / (extract(epoch from interval '30 days') * fleet)) into x
      from public.bookings b join public.vehicles v on v.id = b.vehicle_id
     where b.team_id = t.team_id and b.status in ('active', 'completed') and b.start_date < now_ts
       and b.end_date > now_ts - interval '30 days'
       and v.archived_at is null and v.trashed_at is null and coalesce(v.status, '') <> 'retired' and coalesce(v.current_rate, 0) >= 100;
    assert x between 45 and 75, format('30-day utilization 45–75%% (found %s%%)', x);
    select count(*) into n from public.bookings b
     where b.team_id = t.team_id and b.status = 'completed' and not (b.id = any(kept))
       and coalesce((select sum(p.amount) from public.payments p
                      where p.booking_id = b.id and p.payment_status = 'completed'
                        and coalesce(p.payment_type, '') not in ('fee', 'extension_fees')
                        and coalesce(p.payment_type, '') not ilike 'security%'), 0) < b.total_value - 0.01;
    assert n = 0, format('every completed rental is paid in full by the operator''s own payments (found %s short)', n);
    select count(*) into n from public.bookings a join public.bookings b
        on a.vehicle_id = b.vehicle_id and a.id < b.id and a.start_date < b.end_date and b.start_date < a.end_date
     where a.team_id = t.team_id and a.status in ('confirmed', 'active', 'completed', 'requested')
       and b.status in ('confirmed', 'active', 'completed', 'requested') and a.end_date > now_ts - interval '120 days'
       and not (a.vehicle_id = any(test_cars));
    assert n = 0, format('no demo car is booked twice at once (found %s overlapping pairs)', n);
    select count(*) into n from public.bookings where team_id = t.team_id and status = 'confirmed' and start_date > now_ts;
    assert n > 0, 'rentals are booked ahead';
    checked := checked + 1;
  end loop;
  assert checked > 0, 'at least one team is listed in demo_reset_teams';
  raise notice 'demo_team_state: % team(s), all checks passed', checked;
end $$;
