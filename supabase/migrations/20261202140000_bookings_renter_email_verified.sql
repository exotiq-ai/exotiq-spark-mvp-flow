-- Renter accounts (2026-12-02). A marketplace booking made by a renter who proved their address on the renter
-- site (an e-mailed code, then a short-lived proof checked by rent-create-booking) is marked here. Optional during
-- rollout: bookings without a proof keep false. rent-renter-bookings lists a renter's bookings by address, so the
-- partial index keeps that lookup cheap.
--
-- Applied to production only on the owner's word. Idempotent.
alter table public.bookings
  add column if not exists renter_email_verified boolean not null default false;

comment on column public.bookings.renter_email_verified is
  'True when the renter proved this customer_email with a renter-site sign-in code when booking (rent-create-booking).';

create index if not exists bookings_marketplace_customer_email_idx
  on public.bookings (customer_email, created_at desc)
  where booking_source = 'marketplace';
