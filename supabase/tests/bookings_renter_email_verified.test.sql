-- Read-only check for 20261202140000_bookings_renter_email_verified.sql. Run after applying it:
--   psql ... < supabase/tests/bookings_renter_email_verified.test.sql
begin read only;

do $$
declare col record;
begin
  select data_type, is_nullable, column_default into col
  from information_schema.columns
  where table_schema = 'public' and table_name = 'bookings' and column_name = 'renter_email_verified';
  assert found, 'bookings.renter_email_verified exists';
  assert col.data_type = 'boolean', 'it is a boolean';
  assert col.is_nullable = 'NO', 'it is not null';
  assert col.column_default = 'false', 'it defaults to false';

  assert exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'bookings' and indexname = 'bookings_marketplace_customer_email_idx'
  ), 'the per-renter lookup index exists';

  raise notice 'ok: renter_email_verified and its index are in place';
end $$;

rollback;
