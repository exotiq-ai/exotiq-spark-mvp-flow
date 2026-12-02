// M6d: marketplace booking approval.
// Operator-only POST { booking_id }.
// For marketplace bookings: flips status from 'pending' to 'pending_payment',
// computes payment_due_at (48h from approval, capped at pickup - 2h), and
// sends the renter their payment link.
// For non-marketplace bookings, falls back to the legacy 'confirmed' behavior.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.77.0";
import { sendRenterEmail } from "../_shared/rentEmail.ts";
import { computePaymentDueAt } from "../_shared/rentFormat.ts";
import { loadRenterEmailContext } from "../_shared/renterEmailContext.ts";
import { renterSubject } from "../_shared/renterEmailVars.ts";


const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const logStep = (step: string, details?: Record<string, unknown>) => {
  console.log(`[RENT-APPROVE-BOOKING] ${step}${details ? ` - ${JSON.stringify(details)}` : ""}`);
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "No authorization header provided" }, 401);
    const { data: userData, error: userError } = await admin.auth.getUser(authHeader.replace("Bearer ", ""));
    if (userError || !userData.user) return json({ error: "Not authenticated" }, 401);
    const userId = userData.user.id;

    const body = await req.json().catch(() => ({}));
    const bookingId = typeof body.booking_id === "string" ? body.booking_id.trim() : "";
    if (!bookingId) return json({ error: "booking_id is required" }, 400);

    const { data: booking, error: bookingError } = await admin
      .from("bookings")
      .select(
        "id, booking_ref, status, booking_source, customer_email, customer_name, " +
        "start_date, end_date, pickup_location, total_value, platform_fee_cents, protection_total_cents, " +
        "vehicle_id, vehicle_name, team_id, confirmation_token",
      )
      .eq("id", bookingId)
      .maybeSingle();
    if (bookingError) throw bookingError;
    if (!booking) return json({ error: "Booking not found" }, 404);

    const { data: membership } = await admin
      .from("team_members")
      .select("id")
      .eq("user_id", userId)
      .eq("team_id", booking.team_id)
      .eq("is_active", true)
      .maybeSingle();
    // Platform super admins may approve any tenant's booking (go-live smoke
    // runs and ops escalations); everyone else needs active membership.
    let authorized = Boolean(membership);
    if (!authorized) {
      const { data: isSuper } = await admin.rpc("is_super_admin", { check_user_id: userId });
      authorized = Boolean(isSuper);
    }
    if (!authorized) return json({ error: "Not a member of this booking's team" }, 403);

    // Approvable statuses: legacy direct 'pending' AND marketplace 'requested'
    // (identity verified). 'pending_documents' is intentionally NOT approvable —
    // ID verification stays a precondition for marketplace approval.
    const APPROVABLE = ["pending", "requested"];
    if (!APPROVABLE.includes(booking.status)) {
      return json({ error: `Booking cannot be approved from status: ${booking.status}` }, 409);
    }

    const isMarketplace = booking.booking_source === "marketplace";
    const nextStatus = isMarketplace ? "pending_payment" : "confirmed";
    const approvedAt = new Date().toISOString();
    const updates: Record<string, unknown> = {
      status: nextStatus,
      confirmed_at: isMarketplace ? null : approvedAt,
    };
    if (isMarketplace) {
      updates.payment_due_at = computePaymentDueAt(booking.start_date, approvedAt);
    }

    const { error: updateError } = await admin
      .from("bookings")
      .update(updates)
      .eq("id", bookingId)
      .in("status", APPROVABLE);
    if (updateError) throw updateError;

    // Audit trail — approval was previously invisible (only `updated_at` moved),
    // so nobody could tell who released a booking to payment. Best-effort.
    try {
      await admin.from("user_activity_log").insert({
        user_id: userId,
        team_id: booking.team_id,
        activity_type: "marketplace_booking_approved",
        entity_type: "booking",
        entity_id: bookingId,
        metadata: {
          booking_ref: booking.booking_ref,
          next_status: nextStatus,
          source: booking.booking_source,
          payment_due_at: updates.payment_due_at ?? null,
        },
      });
    } catch (_) {
      // never block approval on audit write
    }




    // Google Calendar sync
    try {
      await admin.functions.invoke("gcal-sync", {
        body: { action: "update", booking_id: bookingId },
      });
    } catch (_) {
      // calendar sync is best-effort
    }

    if (isMarketplace && booking.customer_email) {
      try {
        // Read back after the update so the deadline and status are the ones just written. Renter links are a
        // fixed destination (RENTER_APP_ORIGIN), never this request's origin (the operator app).
        const ctx = await loadRenterEmailContext(admin, bookingId);
        if (!ctx) throw new Error("booking not found for email");
        await sendRenterEmail({
          templateName: "paymentApproved",
          to: booking.customer_email,
          subject: renterSubject("paymentApproved", ctx.variables),
          variables: ctx.variables,
          idempotencyKey: `approve-${booking.booking_ref}`,
          replyTo: ctx.replyTo,
          fromName: ctx.variables.OPERATOR_NAME,
          tags: [{ name: "booking_ref", value: booking.booking_ref }, { name: "email_type", value: "payment_approved" }],
        });
        logStep("Payment-approved email sent", { bookingRef: booking.booking_ref });
      } catch (emailError) {
        logStep("Payment-approved email failed", { bookingRef: booking.booking_ref, error: String(emailError) });
        // Booking approval succeeds; email failure is logged and does not roll back.
      }
    }

    logStep("Approved", { bookingRef: booking.booking_ref, nextStatus, marketplace: isMarketplace });
    return json({ status: nextStatus, payment_due_at: updates.payment_due_at ?? null });
  } catch (error) {
    console.error("[RENT-APPROVE-BOOKING] error", error);
    return json({ error: "Unable to approve booking" }, 500);
  }
});
