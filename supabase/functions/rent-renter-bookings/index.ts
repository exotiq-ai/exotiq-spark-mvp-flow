// Renter accounts (2026-12-02): the bookings of one verified renter, for the renter site's account page.
//
// POST { proof } where proof is the short-lived proof the renter site mints for a signed-in renter
// (_shared/renterProof.ts). Returns that address's marketplace bookings, newest first, with what the account
// page lists and the private token its existing booking page needs. Nothing about any other renter, and no
// operator contact details (the booking page shows those after payment).
//
// config.toml: verify_jwt = false (called from the browser with the anon key, like the other rent-* functions).

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.77.0";
import { checkRateLimit, clientIp } from "../_shared/rateLimit.ts";
import { verifyRenterProof } from "../_shared/renterProof.ts";
import { loadEmailVehicle } from "../_shared/renterEmailContext.ts";
import { renterBookingSummary, type RenterBookingRow } from "../_shared/renterBookings.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_PER_HOUR = 60;
const WINDOW_SECONDS = 3600;
const MAX_BOOKINGS = 50;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const ip = clientIp(req);
  if (!(await checkRateLimit(`rent-renter-bookings:${ip}`, MAX_PER_HOUR, WINDOW_SECONDS))) {
    return json({ error: "Too many requests" }, 429);
  }

  try {
    const body = await req.json().catch(() => ({}));
    const proof = await verifyRenterProof(body?.proof, Deno.env.get("RENTER_PROOF_SECRET"));
    if (!proof.ok) {
      if (proof.reason === "not_configured") return json({ error: "Not available" }, 503);
      return json({ error: "Sign in again to see your bookings." }, 401);
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );

    const { data: rows, error } = await admin
      .from("bookings")
      .select(
        "booking_ref, status, start_date, end_date, created_at, vehicle_id, vehicle_name, team_id, total_value, " +
          "platform_fee_cents, protection_total_cents, state_fee_cents, processing_fee_cents, confirmation_token",
      )
      .eq("booking_source", "marketplace")
      .eq("customer_email", proof.email)
      .order("created_at", { ascending: false })
      .limit(MAX_BOOKINGS);
    if (error) throw error;
    const bookings = (rows ?? []) as unknown as RenterBookingRow[];

    const teamIds = Array.from(new Set(bookings.map((b) => b.team_id).filter(Boolean)));
    const { data: teams } = teamIds.length
      ? await admin.from("teams").select("id, slug, name, currency, timezone").in("id", teamIds)
      : { data: [] };
    const teamById = new Map((teams ?? []).map((t) => [t.id as string, t]));

    const vehicleIds = Array.from(new Set(bookings.map((b) => b.vehicle_id).filter((v): v is string => Boolean(v))));
    const vehicles = new Map(await Promise.all(vehicleIds.map(async (id) => [id, await loadEmailVehicle(admin, id)] as const)));

    return json({
      email: proof.email,
      bookings: bookings.map((b) =>
        renterBookingSummary(b, teamById.get(b.team_id) ?? null, b.vehicle_id ? vehicles.get(b.vehicle_id) ?? null : null)
      ),
    });
  } catch (error) {
    console.error("[RENT-RENTER-BOOKINGS] error", error);
    return json({ error: "Unable to load bookings" }, 500);
  }
});
