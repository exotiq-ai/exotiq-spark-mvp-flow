// M6d: renter transactional email sender.
// Sends the renter templates (templates.ts, filled by render.ts) via Resend.
// Internal-only: gated by INTERNAL_FUNCTION_TOKEN. Called by other edge
// functions and the payment scheduler, never directly from the browser.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { templates, TemplateName } from "./templates.ts";
import { missingVariables, renderTemplate, type TemplateVars } from "./render.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-internal-token",
};

interface SendBody {
  templateName: TemplateName;
  to: string;
  subject: string;
  variables: TemplateVars;
  idempotencyKey?: string;
  replyTo?: string;
  /** Tenant display name for the From header ("Exotics By The Bay <bookings@…>"). */
  fromName?: string;
  tags?: Array<{ name: string; value: string }>;
  bcc?: string | string[];
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const internalToken = Deno.env.get("INTERNAL_FUNCTION_TOKEN");
    const provided = req.headers.get("x-internal-token");
    if (!internalToken || provided !== internalToken) {
      return jsonResponse({ error: "Forbidden" }, 403);
    }

    const apiKey = Deno.env.get("RESEND_API_KEY");
    if (!apiKey) return jsonResponse({ error: "RESEND_API_KEY not configured" }, 500);

    const body = (await req.json()) as SendBody;
    if (!body?.to || !body?.subject || !body?.templateName || !body?.variables) {
      return jsonResponse({ error: "templateName, to, subject, variables required" }, 400);
    }

    const template = templates[body.templateName];
    if (!template) {
      return jsonResponse({ error: `Unknown template: ${body.templateName}` }, 400);
    }

    // Every placeholder and section the template names must be supplied (an empty string is fine), checked
    // BEFORE filling: filling turns a missing variable into "", so a caller that forgot one would send blank-field
    // mail ("auto-cancels at unless .") with a 200. Found on the rehearsal, 2026-11-01. Values are HTML-escaped
    // when filled: operator-entered fields must never inject markup into a renter email (render.ts).
    const supplied = body.variables ?? {};
    const missing = missingVariables(template, supplied);
    if (missing.length > 0) {
      return jsonResponse({ error: "Unresolved template variables", variables: missing }, 400);
    }

    const { html, text } = renderTemplate(template, supplied);

    // Tenant-first branding (2026-08-18): the operator's business name is the
    // From display name; the sending address stays on the platform domain so
    // DKIM/SPF continue to pass. Falls back to the platform default when a
    // caller doesn't supply a tenant name.
    const fromDefault = Deno.env.get("RENTER_EMAIL_FROM") ?? "exotiq <bookings@exotiq.rent>";
    const fromAddress = (fromDefault.match(/<([^>]+)>/)?.[1] ?? fromDefault).trim();
    const cleanFromName = (body.fromName ?? "")
      .replace(/[<>"\r\n]/g, "")
      .trim()
      .slice(0, 60);
    const from = cleanFromName ? `${cleanFromName} <${fromAddress}>` : fromDefault;
    const replyTo = body.replyTo ?? Deno.env.get("RENTER_EMAIL_REPLY_TO") ?? "support@exotiq.ai";

    const payload: Record<string, unknown> = {
      from,
      to: [body.to],
      subject: body.subject,
      html,
      text,
      reply_to: replyTo,
    };
    if (body.tags) payload.tags = body.tags;
    if (body.bcc) payload.bcc = Array.isArray(body.bcc) ? body.bcc : [body.bcc];

    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };
    if (body.idempotencyKey) headers["Idempotency-Key"] = body.idempotencyKey;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error("Resend send failed", res.status, json);
      return jsonResponse({ error: "Resend send failed", status: res.status, detail: json }, 502);
    }

    return jsonResponse({ message_id: (json as { id?: string })?.id ?? null });
  } catch (err) {
    console.error("send-renter-email error", err);
    return jsonResponse({ error: (err as Error).message || "Unknown error" }, 500);
  }
});
