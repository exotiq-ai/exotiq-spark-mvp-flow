-- Undo one run of public.reset_demo_team() (or of tick_demo_team()): every row the run changed or deleted goes back
-- to how it was, and every row it added is removed. Take the run id from the run's summary (run_id) or from
-- public.demo_refresh_log. Undo runs newest first if there were several.
--   psql -v run_id=<run uuid> -f supabase/snippets/undo_demo_team_reset.sql
-- Not undone: vehicles.revenue / vehicles.utilization (recomputed by the next reset) and the in-app notifications
-- the run removed (it only removed the ones its own triggers had just created).
\set ON_ERROR_STOP on
begin;
select set_config('demo.undo_run', :'run_id', true);

do $undo$
declare
  v_run uuid := current_setting('demo.undo_run')::uuid;
  v_team uuid;
  -- children first when removing, parents first when putting back
  c_remove constant text[] := array['vehicle_expenses', 'payments', 'partner_payouts', 'vehicle_tasks', 'maintenance_schedules',
                                    'customer_notes', 'identity_verifications', 'bookings', 'customers', 'documents',
                                    'damage_claims', 'work_orders', 'vehicles'];
  -- (rows that pointed at a deleted booking or customer are only ever changed, never added or removed)
  c_restore constant text[] := array['vehicles', 'customers', 'bookings', 'payments', 'partner_payouts', 'customer_notes',
                                     'identity_verifications', 'vehicle_tasks', 'maintenance_schedules', 'work_orders',
                                     'documents', 'damage_claims', 'vehicle_expenses', 'vehicle_inspections', 'messages',
                                     'automated_messages', 'tenant_invoices'];
  t text;
  c text;
  cols text;
  n integer;
begin
  if not exists (select 1 from public.demo_refresh_log where run_id = v_run) then
    raise exception 'undo_demo_team_reset: no log rows for run %', v_run;
  end if;

  -- the first entry for a row in the run is its state before the run (null: the run added it)
  create temp table undo_rows on commit drop as
  select distinct on (table_name, row_id) table_name, row_id, before
    from public.demo_refresh_log
   where run_id = v_run
   order by table_name, row_id, id;

  select coalesce((select (before ->> 'team_id')::uuid from undo_rows where table_name = 'bookings' and before is not null limit 1),
                  (select b.team_id from undo_rows u join public.bookings b on b.id = u.row_id where u.table_name = 'bookings' limit 1))
    into v_team;

  -- 1. rows the run added
  foreach t in array c_remove loop
    execute format('delete from public.%I where id in (select row_id from undo_rows where table_name = %L and before is null)', t, t);
    get diagnostics n = row_count;
    if n > 0 then raise notice 'removed % % row(s) the run added', n, t; end if;
  end loop;

  -- 2. rows the run deleted: put back whole (insert triggers may fill a few empty columns; step 3 empties them again)
  foreach t in array c_restore loop
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into cols
      from pg_attribute a
     where a.attrelid = format('public.%I', t)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '';
    execute format(
      'insert into public.%1$I (%2$s)
       select %2$s from undo_rows u, jsonb_populate_record(null::public.%1$I, u.before)
        where u.table_name = %1$L and u.before is not null
          and not exists (select 1 from public.%1$I x where x.id = u.row_id)',
      t, cols);
    get diagnostics n = row_count;
    if n > 0 then raise notice 'put back % deleted % row(s)', n, t; end if;
  end loop;

  -- 3. rows the run changed: one column at a time, only where it differs, so a trigger on a column (booking
  --    status, a claim's cost) fires only when that column really goes back
  foreach t in array c_restore loop
    for c in select a.attname from pg_attribute a
              where a.attrelid = format('public.%I', t)::regclass and a.attnum > 0 and not a.attisdropped
                and a.attgenerated = '' and a.attname not in ('id', 'updated_at')
              order by a.attnum loop
      execute format(
        'update public.%1$I x set %2$I = r.%2$I
           from undo_rows u, jsonb_populate_record(null::public.%1$I, u.before) r
          where u.table_name = %1$L and u.before is not null and x.id = u.row_id and x.%2$I is distinct from r.%2$I',
        t, c);
      get diagnostics n = row_count;
      if n > 0 then raise notice 'restored %.% on % row(s)', t, c, n; end if;
    end loop;
  end loop;

  -- the undo's own writes post in-app notices (booking and payment triggers) and may log expenses (a claim's
  -- cost going back); remove what this transaction added
  if v_team is not null then
    delete from public.notifications
     where xmin = pg_current_xact_id()::xid
       and user_id in (select user_id from public.team_members where team_id = v_team);
    delete from public.vehicle_expenses
     where team_id = v_team and xmin = pg_current_xact_id()::xid
       and not exists (select 1 from undo_rows u where u.table_name = 'vehicle_expenses' and u.row_id = vehicle_expenses.id);
  end if;
end
$undo$;

commit;
