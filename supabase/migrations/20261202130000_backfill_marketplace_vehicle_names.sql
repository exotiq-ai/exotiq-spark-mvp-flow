-- Marketplace bookings never stored the car's name (create_marketplace_booking does not write vehicle_name), so
-- renter emails and calendar entries fell back to the word "Vehicle". From this release rent-create-booking stores
-- the listing's name on each new booking, and every renter email looks the name up when it is missing. This fills
-- the name on older marketplace bookings, with the expression the listing uses (the car's own name, else
-- "year make model"), the same as the 2026-08-08 backfill.
--
-- A data write on production: applied only on the owner's word. Idempotent: it touches only rows whose name is
-- still empty, and running it again changes nothing.
update public.bookings b
set vehicle_name = coalesce(nullif(btrim(v.name), ''), nullif(concat_ws(' ', v.year::text, v.make, v.model), ''))
from public.vehicles v
where v.id = b.vehicle_id
  and b.booking_source = 'marketplace'
  and nullif(btrim(coalesce(b.vehicle_name, '')), '') is null
  and coalesce(nullif(btrim(v.name), ''), nullif(concat_ws(' ', v.year::text, v.make, v.model), '')) is not null;
