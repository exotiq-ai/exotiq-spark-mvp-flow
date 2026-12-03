import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import {
  exportTeam,
  operatorRows,
  paymentsCsv,
  paymentsIif,
  queryBounds,
  type ExportPayment,
} from "../_shared/paymentExport.ts";

// Vault → Export payments (CSV and QuickBooks IIF) for the team the dialog names. What counts as the operator's
// rental income, and so what QuickBooks receives, is decided in _shared/paymentExport.ts.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const logStep = (step: string, details?: Record<string, unknown>) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : "";
  console.log(`[EXPORT-PAYMENTS] ${step}${detailsStr}`);
};

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status });

// Supabase returns at most 1,000 rows a request: read the export a page at a time.
const PAGE_SIZE = 1000;
const MAX_ROWS = 50_000;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    logStep("Function started");

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    if (!supabaseUrl || !anonKey) throw new Error("The export is not configured (SUPABASE_URL / SUPABASE_ANON_KEY).");
    const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
      auth: { persistSession: false },
    });

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Please sign in to export payments." }, 401);
    const token = authHeader.replace(/^Bearer\s+/i, "");
    const { data: userData, error: userError } = await admin.auth.getUser(token);
    const user = userData?.user;
    if (userError || !user?.id) return json({ error: "Please sign in to export payments." }, 401);
    logStep("User authenticated", { userId: user.id });

    const body = await req.json().catch(() => ({}));
    const format = typeof body?.format === "string" ? body.format : "csv";
    const timeZone = typeof body?.time_zone === "string" ? body.time_zone : null;
    const bounds = queryBounds(body?.start_date, body?.end_date);
    if (!bounds.ok) return json({ error: bounds.error }, 400);

    // The team's payments, as the rest of Vault reads them: the caller must be an active member of the team.
    const { data: memberships, error: memberError } = await admin
      .from("team_members")
      .select("team_id")
      .eq("user_id", user.id)
      .eq("is_active", true);
    if (memberError) throw new Error(`Database error: ${memberError.message}`);
    const team = exportTeam(
      (memberships ?? []).map((m: { team_id: string }) => m.team_id),
      body?.team_id,
    );
    if (!team.ok) return json({ error: team.error }, 403);

    // Read as the signed-in person, so the payments table's own row rules (RLS) apply as well as the team filter.
    const asCaller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });

    const payments: ExportPayment[] = [];
    while (payments.length < MAX_ROWS) {
      let query = asCaller
        .from("payments")
        .select(`
          id,
          amount,
          payment_type,
          payment_method,
          payment_status,
          refund_amount,
          transaction_date,
          notes,
          created_at,
          booking_id,
          bookings (
            customer_name,
            customer_email,
            start_date,
            end_date,
            vehicle_id,
            vehicles (name, make, model, license_plate)
          )
        `)
        .eq("team_id", team.teamId);
      if (bounds.gte) query = query.gte("created_at", bounds.gte);
      if (bounds.lte) query = query.lte("created_at", bounds.lte);
      const from = payments.length;
      const { data, error: dbError } = await query
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + PAGE_SIZE - 1);
      if (dbError) throw new Error(`Database error: ${dbError.message}`);
      const page = (data ?? []) as unknown as ExportPayment[];
      payments.push(...page);
      if (page.length < PAGE_SIZE) break;
    }

    logStep("Fetched payments", { count: payments.length, teamId: team.teamId, format });
    const day = new Date().toISOString().split("T")[0];

    if (format === "csv") {
      return new Response(paymentsCsv(payments, timeZone), {
        headers: {
          ...corsHeaders,
          "Content-Type": "text/csv",
          "Content-Disposition": `attachment; filename="payments-export-${day}.csv"`,
        },
        status: 200,
      });
    }

    if (format === "quickbooks") {
      return new Response(paymentsIif(payments, timeZone), {
        headers: {
          ...corsHeaders,
          "Content-Type": "text/plain",
          "Content-Disposition": `attachment; filename="payments-quickbooks-${day}.iif"`,
        },
        status: 200,
      });
    }

    // Default: JSON — the operator's own payment rows (never the Exotiq charge).
    return json({ payments: operatorRows(payments) }, 200);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logStep("ERROR", { message: errorMessage });
    return json({ error: errorMessage }, 500);
  }
});
