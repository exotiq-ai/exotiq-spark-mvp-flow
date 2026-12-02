// Loads what every renter email needs for one booking (the booking, its team, the car as the listing shows it,
// the hero photo, the pickup city, the renter's ID status) and builds the shared variables (renterEmailVars.ts).
// Every renter email sender goes through here, so the car's name and the totals are the same in all of them.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.77.0";
import { resolveRenterReplyTo } from "./rentEmail.ts";
import {
  type EmailBooking,
  type EmailTeam,
  type EmailVehicle,
  listingVehicleName,
  renterEmailVariables,
} from "./renterEmailVars.ts";

const BOOKING_COLUMNS =
  "id, booking_ref, status, customer_id, customer_email, customer_name, start_date, end_date, pickup_location, " +
  "vehicle_id, vehicle_name, team_id, total_value, platform_fee_cents, protection_total_cents, state_fee_cents, " +
  "processing_fee_cents, confirmation_token, payment_due_at, paid_at";

type BookingRow = EmailBooking & {
  id: string;
  status: string | null;
  customer_id: string | null;
  customer_email: string | null;
  vehicle_id: string | null;
  team_id: string;
};

export type RenterEmailContext = {
  booking: BookingRow;
  team: EmailTeam & { id?: string };
  vehicle: EmailVehicle | null;
  replyTo: string;
  variables: Record<string, string>;
};

export function renterOrigin(): string {
  return Deno.env.get("RENTER_APP_ORIGIN") ?? "https://book.exotiq.rent";
}

/** The car as the public listing shows it: name, slug, hero photo (public_vehicle_by_slug's rule) and pickup city. */
export async function loadEmailVehicle(db: SupabaseClient, vehicleId: string | null | undefined): Promise<EmailVehicle | null> {
  if (!vehicleId) return null;
  const { data: v } = await db
    .from("vehicles")
    .select("name, year, make, model, slug, image_url, location_id")
    .eq("id", vehicleId)
    .maybeSingle();
  if (!v) return null;
  let hero: string | null = v.image_url ?? null;
  if (!hero) {
    const { data: p } = await db
      .from("vehicle_photos")
      .select("url, enhanced_url, is_visible, is_vehicle_confirmed")
      .eq("vehicle_id", vehicleId)
      .order("display_order", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true })
      .limit(10);
    const first = (p ?? []).find((r) => r.is_visible !== false && r.is_vehicle_confirmed !== false);
    hero = first ? (first.enhanced_url ?? first.url ?? null) : null;
  }
  let city: string | null = null;
  let state: string | null = null;
  if (v.location_id) {
    const { data: l } = await db
      .from("locations")
      .select("city, state, is_active")
      .eq("id", v.location_id)
      .maybeSingle();
    if (l && l.is_active !== false) {
      city = l.city ?? null;
      state = l.state ?? null;
    }
  }
  return {
    name: v.name,
    year: v.year,
    make: v.make,
    model: v.model,
    slug: v.slug,
    hero_photo_url: hero,
    pickup_city: city,
    pickup_state: state,
  };
}

/** The listing's name for a car, for storing on a booking at creation. Empty when the car is not found. */
export async function loadListingVehicleName(db: SupabaseClient, vehicleId: string | null | undefined): Promise<string> {
  if (!vehicleId) return "";
  const { data } = await db.from("vehicles").select("name, year, make, model").eq("id", vehicleId).maybeSingle();
  return listingVehicleName(data);
}

export async function loadRenterEmailContext(db: SupabaseClient, bookingId: string): Promise<RenterEmailContext | null> {
  const { data: booking } = await db.from("bookings").select(BOOKING_COLUMNS).eq("id", bookingId).maybeSingle();
  if (!booking) return null;
  const b = booking as unknown as BookingRow;

  const [{ data: team }, vehicle, customer] = await Promise.all([
    db
      .from("teams")
      .select("id, slug, name, currency, timezone, support_email, support_phone")
      .eq("id", b.team_id)
      .maybeSingle(),
    loadEmailVehicle(db, b.vehicle_id),
    b.customer_id
      ? db.from("customers").select("identity_status").eq("id", b.customer_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const replyTo = resolveRenterReplyTo(team?.support_email);
  const variables = renterEmailVariables({
    booking: b,
    team,
    vehicle,
    idVerified: (customer?.data as { identity_status?: string } | null)?.identity_status === "verified",
    origin: renterOrigin(),
    replyTo,
  });
  return { booking: b, team: team ?? {}, vehicle, replyTo, variables };
}

/** The footer line for the copies sent to a rental company's own team. */
export function operatorSupportLine(): string {
  return "Sent to your team by Drive Exotiq. Manage this booking in the Command Center.";
}
