-- Read-only summary of a demo team by the app's own rules (src/lib/fleetMetrics.ts, src/lib/outstandingBalances.ts,
-- src/hooks/useDailyBrief.ts): the before / after table for a reset. Changes nothing. One JSON row.
--   psql -At -v team=<demo team uuid> -f supabase/snippets/demo_team_summary.sql
-- "fleet" counts every car not archived, trashed or retired (the team's test cars included, as the app does).
with t as (select coalesce(nullif(timezone,''),'America/Phoenix') tz from teams where id = :'team'),
d as (select ((now() at time zone tz)::date::timestamp at time zone tz) d0, (((now() at time zone tz)::date + 1)::timestamp at time zone tz) d1 from t),
fleet as (select id, current_rate from vehicles where team_id = :'team' and archived_at is null and trashed_at is null and coalesce(status,'') <> 'retired'),
b as (select * from bookings where team_id = :'team'),
paid as (select booking_id, sum(amount) filter (where payment_status = 'completed' and coalesce(payment_type,'') not in ('fee','extension_fees')) op
           from payments where team_id = :'team' group by 1),
owed as (select b.id, greatest(b.total_value - coalesce(p.op,0),0) amt from b left join paid p on p.booking_id = b.id
          where b.status in ('pending','pending_payment','confirmed','active')
            and not (b.booking_source = 'marketplace' and (b.operator_payment_intent_id is not null or b.exotiq_payment_intent_id is not null or b.paid_at is not null))
            and coalesce(p.op,0) < b.total_value - 0.01),
util30 as (select round(100.0 * sum(extract(epoch from least(b.end_date, now()) - greatest(b.start_date, now() - interval '30 days'))) / (extract(epoch from interval '30 days') * (select count(*) from fleet))) u
             from b where b.status in ('active','completed') and b.vehicle_id in (select id from fleet) and b.start_date < now() and b.end_date > now() - interval '30 days'),
dbl as (select count(*) n from b x join b y on x.vehicle_id = y.vehicle_id and x.id < y.id and x.start_date < y.end_date and y.start_date < x.end_date
         where x.status in ('confirmed','active','completed','requested') and y.status in ('confirmed','active','completed','requested')
           and x.end_date > now() - interval '120 days')
select jsonb_build_object(
  'fleet', (select count(*) from fleet),
  'out_now', (select count(distinct vehicle_id) from b where status in ('confirmed','active') and start_date <= now() and (end_date >= now() or status = 'active') and vehicle_id in (select id from fleet)),
  'late_returns', (select count(*) from b where status = 'active' and end_date < now()),
  'never_picked_up', (select count(*) from b where status = 'confirmed' and end_date < now()),
  'awaiting_checkout', (select count(*) from b, d where status = 'confirmed' and start_date >= d0 and start_date <= now() and end_date >= now()),
  'pickups_today', (select count(*) from b, d where status in ('confirmed','pending','active') and start_date >= d0 and start_date < d1),
  'returns_today_to_come', (select count(*) from b, d where status in ('confirmed','active') and end_date >= d0 and end_date < d1),
  'returns_today_all', (select count(*) from b, d where status in ('confirmed','active','completed') and end_date >= d0 and end_date < d1),
  'balances_outstanding', (select count(*) from owed),
  'owed_amount', (select coalesce(round(sum(amt)),0) from owed),
  'requests_waiting', (select count(*) from b where status = 'requested'),
  'need_confirming', (select count(*) from b where status in ('pending','pending_documents','pending_payment')),
  'tasks_overdue', (select count(*) from vehicle_tasks where team_id = :'team' and status in ('pending','in_progress') and due_at < now()),
  'tasks_open', (select count(*) from vehicle_tasks where team_id = :'team' and status in ('pending','in_progress')),
  'maintenance_in_service', (select count(*) from maintenance_schedules where team_id = :'team' and status in ('scheduled','in_progress')),
  'docs_expired', (select count(*) from documents where team_id = :'team' and expires_at < now()),
  'docs_expiring_30d', (select count(*) from documents where team_id = :'team' and expires_at between now() and now() + interval '30 days'),
  'customer_docs_expiring_7d', (select count(*) from customers where team_id = :'team' and (license_expiry between now()::date and (now() + interval '7 days')::date or insurance_expiry between now()::date and (now() + interval '7 days')::date)),
  'open_damage', (select count(*) from damage_claims where team_id = :'team' and claim_status = 'open'),
  'work_orders_open', (select count(*) from work_orders where team_id = :'team' and status in ('new','triaged','scheduled','in_progress','blocked_parts','blocked_vendor','qa_review')),
  'cars_in_maintenance', (select count(*) from vehicles where team_id = :'team' and status = 'maintenance'),
  'lapsed_marketplace', (select count(*) from b where status = 'payment_expired' and booking_source = 'marketplace'),
  'utilization_30d_pct', (select u from util30),
  'revenue_30d', (select round(sum(total_value)) from b where status = 'completed' and end_date between now() - interval '30 days' and now()),
  'collected_30d_operator', (select round(sum(amount)) from payments where team_id = :'team' and payment_status = 'completed' and coalesce(payment_type,'') not in ('fee','extension_fees') and transaction_date between now() - interval '30 days' and now()),
  'exotiq_fees_30d', (select round(sum(amount)) from payments where team_id = :'team' and payment_type in ('fee','extension_fees') and payment_status = 'completed' and transaction_date between now() - interval '30 days' and now()),
  'new_24h', (select count(*) from b where created_at > now() - interval '24 hours' and created_at <= now()),
  'future_confirmed', (select count(*) from b where status = 'confirmed' and start_date > now()),
  'double_bookings_120d', (select n from dbl),
  'completed_not_fully_paid', (select count(*) from b left join paid p on p.booking_id = b.id where b.status = 'completed' and coalesce(p.op,0) < b.total_value - 0.01),
  'qa_named_customers', (select count(*) from customers where team_id = :'team' and full_name ~* '\m(qa|e2e|smoke|redteam|test|verify|dummy)\M'),
  'bookings_total', (select count(*) from b),
  'payments_total', (select count(*) from payments where team_id = :'team')
) from t;
