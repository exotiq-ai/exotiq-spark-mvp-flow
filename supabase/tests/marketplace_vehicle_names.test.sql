-- Read-only check for 20261202130000_backfill_marketplace_vehicle_names.sql. Run after applying it:
--   psql ... < supabase/tests/marketplace_vehicle_names.test.sql
-- Every marketplace booking whose car has a name (or year, make and model) now carries that name.
begin read only;

do $$
declare missing int;
begin
  select count(*) into missing
  from public.bookings b
  join public.vehicles v on v.id = b.vehicle_id
  where b.booking_source = 'marketplace'
    and nullif(btrim(coalesce(b.vehicle_name, '')), '') is null
    and coalesce(nullif(btrim(v.name), ''), nullif(concat_ws(' ', v.year::text, v.make, v.model), '')) is not null;
  assert missing = 0, format('%s marketplace bookings still have no car name', missing);
  raise notice 'ok: every marketplace booking with a named car carries the name';
end $$;

rollback;
