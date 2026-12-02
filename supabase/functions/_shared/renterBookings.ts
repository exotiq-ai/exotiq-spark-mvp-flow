// Renter accounts (2026-12-02): one booking as the renter site's account page lists it. Pure, tested in vitest.
// No operator contact details here: the booking page shows them after payment.

import { emailImageUrl, type EmailVehicle, formatDay, renterMoneyCents, vehicleNameForEmail } from "./renterEmailVars.ts";
import { formatPickupTime } from "./rentFormat.ts";

export type RenterBookingRow = {
  booking_ref: string;
  status: string | null;
  start_date: string;
  end_date: string;
  created_at: string | null;
  vehicle_id: string | null;
  vehicle_name: string | null;
  team_id: string;
  total_value: number | string | null;
  platform_fee_cents: number | string | null;
  protection_total_cents: number | string | null;
  state_fee_cents: number | string | null;
  processing_fee_cents: number | string | null;
  confirmation_token: string | null;
};

export type RenterBookingTeam = { slug?: string | null; name?: string | null; currency?: string | null; timezone?: string | null };

export type RenterBookingSummary = {
  booking_ref: string;
  status: string;
  vehicle_name: string;
  vehicle_photo_url: string | null;
  operator_name: string;
  operator_slug: string | null;
  time_zone: string;
  start_at: string;
  end_at: string;
  /** "Mon, Dec 14" and "10:00 AM MST", in the team's time zone. */
  start_day: string;
  start_time: string;
  end_day: string;
  end_time: string;
  currency: string;
  /** Rental plus service fee: the full total the renter saw. */
  total_cents: number;
  confirmation_token: string | null;
  created_at: string | null;
};

export function renterBookingSummary(
  b: RenterBookingRow,
  team: RenterBookingTeam | null,
  vehicle: EmailVehicle | null,
): RenterBookingSummary {
  const tz = team?.timezone?.trim() || "UTC";
  return {
    booking_ref: b.booking_ref,
    status: b.status ?? "requested",
    vehicle_name: vehicleNameForEmail(b, vehicle),
    vehicle_photo_url: emailImageUrl(vehicle?.hero_photo_url) || null,
    operator_name: team?.name?.trim() || "The rental company",
    operator_slug: team?.slug ?? null,
    time_zone: tz,
    start_at: b.start_date,
    end_at: b.end_date,
    start_day: formatDay(b.start_date, tz),
    start_time: formatPickupTime(b.start_date, tz),
    end_day: formatDay(b.end_date, tz),
    end_time: formatPickupTime(b.end_date, tz),
    currency: (team?.currency ?? "USD").toUpperCase(),
    total_cents: renterMoneyCents({ ...b, booking_ref: b.booking_ref }).total,
    confirmation_token: b.confirmation_token,
    created_at: b.created_at,
  };
}
