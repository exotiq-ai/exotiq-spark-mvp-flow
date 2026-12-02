// M6d: payment scheduler.
// Runs every 15 minutes via pg_cron. Handles four jobs:
//   1. Expire overdue marketplace bookings and notify renter + operator.
//   2. Send 24-hour payment reminder to pending_payment bookings.
//   3. Warn renter + operator before an unfinished request is cancelled.
//   4. Notify renter + operator after an unfinished request was cancelled.
// Every email's shared variables come from loadRenterEmailContext, so the car's name and totals match the others.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.77.0";

import { sendRenterEmail } from "../_shared/rentEmail.ts";
import { requireCronToken } from "../_shared/serviceAuth.ts";
import { formatPaymentDeadline } from "../_shared/rentFormat.ts";
import { loadRenterEmailContext, operatorSupportLine } from "../_shared/renterEmailContext.ts";
import { renterSubject } from "../_shared/renterEmailVars.ts";

const OPERATOR_APP = "https://app.exotiq.ai";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-token",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const logStep = (step: string, details?: Record<string, unknown>) => {
  console.log(`[RENT-PAYMENT-SCHEDULER] ${step}${details ? ` - ${JSON.stringify(details)}` : ""}`);
};

interface ExpiredBooking {
  booking_id: string;
  booking_ref: string;
  team_id: string;
}

async function getOperatorEmails(db: SupabaseClient, teamId: string): Promise<string[]> {
  const { data } = await db
    .from("team_members")
    .select("profiles(email)")
    .eq("team_id", teamId)
    .eq("is_active", true)
    .in("role", ["owner", "admin"]);
  return (data ?? [])
    // profiles is one row at runtime (many-to-one); the generated type says an array, so accept both.
    .map((row: { profiles: { email: string | null } | Array<{ email: string | null }> | null }) =>
      Array.isArray(row.profiles) ? row.profiles[0]?.email : row.profiles?.email)
    .filter((email): email is string => Boolean(email));
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  // Scheduler-only: must present the shared cron token.
  const auth = requireCronToken(req);
  if (!auth.ok) return auth.response(corsHeaders);

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );

    let expiredCount = 0;
    let reminderCount = 0;
    let errorCount = 0;

    // 1. Expiry sweep
    const { data: expired, error: expiryError } = await admin.rpc("expire_overdue_payment_bookings");
    if (expiryError) {
      console.error("[RENT-PAYMENT-SCHEDULER] expiry sweep failed", expiryError);
      return json({ error: "Expiry sweep failed", detail: expiryError }, 500);
    }

    for (const booking of (expired ?? []) as ExpiredBooking[]) {
      expiredCount += 1;
      const ctx = await loadRenterEmailContext(admin, booking.booking_id);
      if (!ctx) {
        logStep("Booking not found for expiry email", { bookingRef: booking.booking_ref });
        errorCount += 1;
        continue;
      }
      const vars = ctx.variables;

      // Renter expiry email
      if (ctx.booking.customer_email) {
        try {
          await sendRenterEmail({
            templateName: "paymentExpired",
            to: ctx.booking.customer_email,
            subject: renterSubject("paymentExpired", vars),
            variables: vars,
            idempotencyKey: `expired-renter-${booking.booking_ref}`,
            replyTo: ctx.replyTo,
            fromName: vars.OPERATOR_NAME,
            tags: [{ name: "booking_ref", value: booking.booking_ref }, { name: "email_type", value: "payment_expired_renter" }],
          });
        } catch (emailError) {
          logStep("Renter expiry email failed", { bookingRef: booking.booking_ref, error: String(emailError) });
          errorCount += 1;
        }
      }

      // Operator expiry email: links to the Command Center, never to the renter's private booking link.
      const operatorEmails = await getOperatorEmails(admin, booking.team_id);
      for (const email of operatorEmails) {
        try {
          await sendRenterEmail({
            templateName: "operatorExpired",
            to: email,
            subject: `Booking ${booking.booking_ref} payment window expired: ${vars.VEHICLE_NAME}`,
            variables: {
              ...vars,
              OPERATOR_URL: `${OPERATOR_APP}/bookings?ref=${encodeURIComponent(booking.booking_ref)}`,
              SUPPORT_LINE: operatorSupportLine(),
            },
            idempotencyKey: `expired-operator-${booking.booking_ref}-${email}`,
            tags: [{ name: "booking_ref", value: booking.booking_ref }, { name: "email_type", value: "payment_expired_operator" }],
          });
        } catch (emailError) {
          logStep("Operator expiry email failed", { bookingRef: booking.booking_ref, error: String(emailError) });
          errorCount += 1;
        }
      }
    }

    // 2. Reminder sweep: pending_payment bookings where due_at - now <= 24h
    //    and reminder has not been sent for this exact window.
    const { data: reminders, error: reminderError } = await admin
      .from("bookings")
      .select("id, booking_ref, customer_email, payment_due_at, payment_reminder_sent_at")
      .eq("status", "pending_payment")
      .eq("booking_source", "marketplace")
      .lte("payment_due_at", new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString())
      .gt("payment_due_at", new Date().toISOString());

    if (reminderError) {
      console.error("[RENT-PAYMENT-SCHEDULER] reminder query failed", reminderError);
      return json({ error: "Reminder query failed", detail: reminderError }, 500);
    }

    for (const booking of (reminders ?? []) as Array<{ id: string; booking_ref: string; customer_email: string | null; payment_reminder_sent_at: string | null }>) {
      // Skip if already sent during this pending_payment window
      if (booking.payment_reminder_sent_at || !booking.customer_email) continue;

      reminderCount += 1;
      const ctx = await loadRenterEmailContext(admin, booking.id);
      if (!ctx) {
        logStep("Booking not found for reminder", { bookingRef: booking.booking_ref });
        errorCount += 1;
        continue;
      }

      try {
        await sendRenterEmail({
          templateName: "paymentReminder",
          to: booking.customer_email,
          subject: renterSubject("paymentReminder", ctx.variables),
          variables: ctx.variables,
          idempotencyKey: `reminder-${booking.booking_ref}`,
          replyTo: ctx.replyTo,
          fromName: ctx.variables.OPERATOR_NAME,
          tags: [{ name: "booking_ref", value: booking.booking_ref }, { name: "email_type", value: "payment_reminder" }],
        });
        await admin
          .from("bookings")
          .update({ payment_reminder_sent_at: new Date().toISOString() })
          .eq("id", booking.id);
      } catch (emailError) {
        logStep("Reminder email failed", { bookingRef: booking.booking_ref, error: String(emailError) });
        errorCount += 1;
      }
    }

    // 3. Unverified-hold WARNING sweep (renter + operator).
    //    Fires within 6-12h of a pending_documents/requested auto-cancel deadline.
    let warningCount = 0;
    const { data: warnings, error: warningError } = await admin.rpc("find_holds_needing_warning");
    if (warningError) {
      console.error("[RENT-PAYMENT-SCHEDULER] warning query failed", warningError);
    }
    for (const b of (warnings ?? []) as Array<{ id: string; booking_ref: string; team_id: string; status: string; deadline: string; customer_email: string | null }>) {
      warningCount += 1;
      const ctx = await loadRenterEmailContext(admin, b.id);
      if (!ctx) { errorCount += 1; continue; }
      const isRenterHold = b.status === "pending_documents";
      const baseVars: Record<string, string> = {
        ...ctx.variables,
        DEADLINE: formatPaymentDeadline(b.deadline, ctx.team.timezone ?? "UTC"),
      };

      // Renter side (only makes sense on pending_documents — ID verification needed)
      if (isRenterHold && b.customer_email) {
        try {
          await sendRenterEmail({
            templateName: "holdWarning",
            to: b.customer_email,
            subject: renterSubject("holdWarningRenter", baseVars),
            variables: { ...baseVars, ACTION_NEEDED: "your ID check", ACTION_URL: baseVars.BOOKING_URL, ACTION_LABEL: "Verify my ID" },
            idempotencyKey: `hold-warn-renter-${b.booking_ref}`,
            replyTo: ctx.replyTo,
            fromName: baseVars.OPERATOR_NAME,
            tags: [{ name: "booking_ref", value: b.booking_ref }, { name: "email_type", value: "hold_warning_renter" }],
          });
        } catch (e) { logStep("Renter warning failed", { ref: b.booking_ref, error: String(e) }); errorCount += 1; }
      }

      // Operator side (both statuses — approve or nudge the renter)
      const opEmails = await getOperatorEmails(admin, b.team_id);
      const opActionNeeded = isRenterHold ? "the renter to finish the ID check" : "your approval";
      const opLabel = isRenterHold ? "Open booking" : "Review and approve";
      for (const email of opEmails) {
        try {
          await sendRenterEmail({
            templateName: "holdWarning",
            to: email,
            subject: `Booking ${b.booking_ref} is cancelled ${baseVars.DEADLINE} without action: ${baseVars.VEHICLE_NAME}`,
            variables: {
              ...baseVars,
              ACTION_NEEDED: opActionNeeded,
              ACTION_URL: `${OPERATOR_APP}/bookings?ref=${encodeURIComponent(b.booking_ref)}`,
              ACTION_LABEL: opLabel,
              SUPPORT_LINE: operatorSupportLine(),
            },
            idempotencyKey: `hold-warn-operator-${b.booking_ref}-${email}`,
            tags: [{ name: "booking_ref", value: b.booking_ref }, { name: "email_type", value: "hold_warning_operator" }],
          });
        } catch (e) { logStep("Operator warning failed", { ref: b.booking_ref, error: String(e) }); errorCount += 1; }
      }

      await admin.from("bookings").update({ expiry_warning_sent_at: new Date().toISOString() }).eq("id", b.id);
    }

    // 4. Unverified-hold CANCELLATION sweep.
    //    expire_unverified_holds cancels stale pending_documents (24h) / requested (72h) rows
    //    and returns them so we can notify both sides.
    let holdCancelledCount = 0;
    const { data: cancelled, error: cancelError } = await admin.rpc("expire_unverified_holds");
    if (cancelError) {
      console.error("[RENT-PAYMENT-SCHEDULER] hold-cancel sweep failed", cancelError);
    }
    for (const row of (cancelled ?? []) as Array<{ booking_id: string; status: string }>) {
      holdCancelledCount += 1;
      const ctx = await loadRenterEmailContext(admin, row.booking_id);
      if (!ctx) { errorCount += 1; continue; }
      const ref = ctx.booking.booking_ref;
      const idTimedOut = row.status === "unverified_hold_expired";

      if (ctx.booking.customer_email) {
        try {
          await sendRenterEmail({
            templateName: "holdCancelled",
            to: ctx.booking.customer_email,
            subject: renterSubject("holdCancelledRenter", ctx.variables),
            variables: {
              ...ctx.variables,
              REASON_HUMAN: idTimedOut ? "the ID check was not finished in time" : "the rental company did not approve it in time",
              ACTION_URL: ctx.variables.STOREFRONT_URL,
              ACTION_LABEL: "Browse other dates",
            },
            idempotencyKey: `hold-cancel-renter-${ref}`,
            replyTo: ctx.replyTo,
            fromName: ctx.variables.OPERATOR_NAME,
            tags: [{ name: "booking_ref", value: ref }, { name: "email_type", value: "hold_cancelled_renter" }],
          });
        } catch (e) { logStep("Renter cancel email failed", { ref, error: String(e) }); errorCount += 1; }
      }
      const opEmails = await getOperatorEmails(admin, ctx.booking.team_id);
      for (const email of opEmails) {
        try {
          await sendRenterEmail({
            templateName: "holdCancelled",
            to: email,
            subject: `Booking ${ref} cancelled automatically: ${ctx.variables.VEHICLE_NAME}`,
            variables: {
              ...ctx.variables,
              REASON_HUMAN: idTimedOut ? "the renter did not finish the ID check in time" : "it was not approved in time",
              ACTION_URL: `${OPERATOR_APP}/bookings`,
              ACTION_LABEL: "Open bookings",
              SUPPORT_LINE: operatorSupportLine(),
            },
            idempotencyKey: `hold-cancel-operator-${ref}-${email}`,
            tags: [{ name: "booking_ref", value: ref }, { name: "email_type", value: "hold_cancelled_operator" }],
          });
        } catch (e) { logStep("Operator cancel email failed", { ref, error: String(e) }); errorCount += 1; }
      }
    }

    logStep("Run complete", { expired: expiredCount, reminders: reminderCount, warnings: warningCount, holdCancelled: holdCancelledCount, errors: errorCount });
    return json({ expired: expiredCount, reminders: reminderCount, warnings: warningCount, holdCancelled: holdCancelledCount, errors: errorCount });
  } catch (error) {
    console.error("[RENT-PAYMENT-SCHEDULER] error", error);
    return json({ error: "Scheduler error" }, 500);
  }
});
