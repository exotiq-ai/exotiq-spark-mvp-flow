// Renter emails in the Drive Exotiq look (renter site PR 128, 2026-12-02). Table-based and inline-styled so they
// survive Gmail, Apple Mail and Outlook. Each template is built from the same parts, in this order: the lockup,
// the car's photo, a status line with a large heading, a trip card, where the booking stands, one gold button,
// and a short footer. render.ts fills the placeholders; renterEmailVars.ts supplies the shared variables.
//
// Words: the car is always {{VEHICLE_NAME}}, the name the listing shows. Money reads Rental, Service fee and Total,
// as on the site. Nothing says "reserved" or "confirmed" before the booking is paid.

const FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const C = {
  page: "#06070a",
  card: "#0D0F14",
  inner: "#161922",
  line: "#2A2E3A",
  ring: "#3A3F4D",
  ink: "#F4F6F9",
  body: "#E1E4EA",
  muted: "#B9BFCC",
  gold: "#C8A664",
  onGold: "#1A1308",
};
const LOCKUP = "https://book.exotiq.rent/images/logos/drive-exotiq-lockup-transparent.png";

const td = (style: string) => `style="font-family:${FONT}; ${style}"`;

function page(title: string, preheader: string, rows: string): string {
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="color-scheme" content="dark">
  <meta name="supported-color-schemes" content="dark">
  <title>${title}</title>
  <!--[if mso]>
  <noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
  <![endif]-->
  <style>
    :root { color-scheme: dark; supported-color-schemes: dark; }
    body { margin: 0; padding: 0; -webkit-text-size-adjust: 100%; }
    a { color: ${C.gold}; }
    @media only screen and (max-width: 620px) {
      .container { width: 100% !important; }
      .px { padding-left: 20px !important; padding-right: 20px !important; }
      .h1 { font-size: 28px !important; line-height: 34px !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background-color:${C.page};" bgcolor="${C.page}">
  <div style="display:none; max-height:0; overflow:hidden; mso-hide:all;">${preheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background-color:${C.page};">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.card}" style="width:600px; max-width:600px; background-color:${C.card}; border:1px solid ${C.line}; border-radius:24px; overflow:hidden;">
${rows}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;
}

const brand = `          <tr>
            <td class="px" style="padding:24px 32px 20px;">
              <img src="${LOCKUP}" width="130" height="26" alt="Drive Exotiq" style="display:block; height:26px; width:auto; border:0;">
            </td>
          </tr>`;

// The listing's hero photo, full width; left out when the car has none.
const photo = `{{#VEHICLE_PHOTO_URL}}
          <tr>
            <td style="padding:0;">
              <img src="{{VEHICLE_PHOTO_URL}}" width="600" alt="{{VEHICLE_NAME}}" style="display:block; width:100%; max-width:600px; height:auto; border:0;">
            </td>
          </tr>{{/VEHICLE_PHOTO_URL}}`;

function status(heading: string, lead: string, label = "Booking {{BOOKING_REF}}"): string {
  return `
          <tr>
            <td class="px" ${td("padding:28px 32px 4px;")}>
              <div style="font-size:15px; line-height:22px; color:${C.gold};">&#9679;&nbsp; ${label}</div>
              <div class="h1" style="padding-top:8px; font-size:34px; line-height:40px; font-weight:600; letter-spacing:-0.5px; color:${C.ink};">${heading}</div>
              <div style="padding-top:10px; font-size:17px; line-height:26px; color:${C.body};">${lead}</div>
            </td>
          </tr>`;
}

type MoneyRow = { label: string; sub?: string; value: string; total?: boolean };

function moneyRows(rows: MoneyRow[]): string {
  return rows
    .map((r) => {
      const left = r.total
        ? `<div style="font-size:16px; line-height:22px; color:${C.ink};">${r.label}</div>${r.sub ? `<div style="font-size:14px; line-height:20px; color:${C.muted};">${r.sub}</div>` : ""}`
        : `<div style="font-size:15px; line-height:22px; color:${C.body};">${r.label}</div>${r.sub ? `<div style="font-size:14px; line-height:20px; color:${C.muted};">${r.sub}</div>` : ""}`;
      const right = r.total
        ? `font-size:24px; line-height:30px; font-weight:600; color:${C.gold};`
        : `font-size:16px; line-height:22px; color:${C.ink};`;
      return `
                <tr>
                  <td ${td(`border-top:1px solid ${C.line}; padding:14px 22px;`)}>${left}</td>
                  <td align="right" ${td(`border-top:1px solid ${C.line}; padding:14px 22px; white-space:nowrap; ${right}`)}>${r.value}</td>
                </tr>`;
    })
    .join("");
}

type TripOptions = {
  returnLabel?: string;
  returnDay?: string;
  returnSub?: string;
  money?: MoneyRow[];
  extra?: string;
};

function tripCard(o: TripOptions = {}): string {
  return `
          <tr>
            <td class="px" style="padding:24px 32px 8px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.inner}" style="background-color:${C.inner}; border:1px solid ${C.line}; border-radius:20px;">
                <tr>
                  <td colspan="2" ${td("padding:20px 22px 16px;")}>
                    <div style="font-size:20px; line-height:26px; font-weight:600; color:${C.ink};">{{VEHICLE_NAME}}</div>
                    <div style="padding-top:4px; font-size:14px; line-height:20px; color:${C.muted};">{{OPERATOR_NAME}}{{#PICKUP_CITY}} &middot; {{PICKUP_CITY}}{{/PICKUP_CITY}}</div>
                  </td>
                </tr>
                <tr>
                  <td width="50%" valign="top" ${td(`border-top:1px solid ${C.line}; padding:16px 22px;`)}>
                    <div style="font-size:14px; line-height:20px; color:${C.muted};">Pickup</div>
                    <div style="padding-top:4px; font-size:17px; line-height:24px; color:${C.ink};">{{PICKUP_DAY}}</div>
                    <div style="font-size:15px; line-height:22px; color:${C.body};">{{PICKUP_TIME}}</div>
                  </td>
                  <td width="50%" valign="top" ${td(`border-top:1px solid ${C.line}; border-left:1px solid ${C.line}; padding:16px 22px;`)}>
                    <div style="font-size:14px; line-height:20px; color:${C.muted};">${o.returnLabel ?? "Return"}</div>
                    <div style="padding-top:4px; font-size:17px; line-height:24px; color:${C.ink};">${o.returnDay ?? "{{RETURN_DAY}}"}</div>
                    <div style="font-size:15px; line-height:22px; color:${C.body};">${o.returnSub ?? "{{DAYS_LABEL}}"}</div>
                  </td>
                </tr>${o.extra ?? ""}${o.money ? moneyRows(o.money) : ""}
              </table>
            </td>
          </tr>`;
}

// "Where your booking stands": the five steps of the site's last screen, in the same order.
type StepState = "done" | "now" | "next";
type Step = { title: string; sub: Partial<Record<StepState, string>> };

const STEP: Record<"request" | "review" | "pay" | "id" | "pickup", Step> = {
  request: { title: "Request sent", sub: { done: "" } },
  review: {
    title: "{{OPERATOR_NAME}} reviews it",
    sub: { now: "They check the dates and your details.", done: "Approved." },
  },
  pay: {
    title: "Pay from your secure link",
    sub: {
      next: "We email it once approved. Nothing is charged before.",
      now: "Pay by {{PAYMENT_DEADLINE}} to keep your dates.",
      done: "Paid.",
    },
  },
  id: {
    title: "Verify your ID",
    sub: {
      next: "About 2 minutes with your driver&rsquo;s license. You can do it now from your booking page.",
      now: "About 2 minutes with your driver&rsquo;s license.",
      done: "Done.",
    },
  },
  pickup: {
    title: "Pick up your car",
    sub: {
      next: "{{PICKUP_DAY}} at {{PICKUP_TIME}}{{#PICKUP_CITY}}, {{PICKUP_CITY}}{{/PICKUP_CITY}}. The rental company collects a refundable deposit at pickup.",
      now: "{{PICKUP_DAY}} at {{PICKUP_TIME}}{{#PICKUP_CITY}}, {{PICKUP_CITY}}{{/PICKUP_CITY}}. The rental company collects a refundable deposit at pickup.",
    },
  },
};

function marker(state: StepState): string {
  if (state === "done") {
    return `<div style="width:24px; height:24px; border-radius:12px; background-color:${C.gold}; color:${C.onGold}; font-size:14px; line-height:24px; text-align:center; font-weight:700;">&#10003;</div>`;
  }
  if (state === "now") {
    return `<div style="width:20px; height:20px; border-radius:12px; border:2px solid ${C.gold}; text-align:center;"><div style="display:inline-block; margin-top:6px; width:8px; height:8px; border-radius:4px; background-color:${C.gold};"></div></div>`;
  }
  return `<div style="width:20px; height:20px; border-radius:12px; border:2px solid ${C.ring};"></div>`;
}

function stepRow(step: Step, state: StepState, last: boolean, subOverride?: string): string {
  const pad = last ? "padding:4px 0 0;" : "padding:4px 0 14px;";
  const sub = subOverride ?? step.sub[state] ?? "";
  const now = state === "now" ? `<span style="font-size:14px; color:${C.gold};">&nbsp;Now</span>` : "";
  const color = state === "next" ? C.body : C.ink;
  return `
                <tr>
                  <td width="36" valign="top" style="${pad}">${marker(state)}</td>
                  <td valign="top" ${td(`${pad} font-size:16px; line-height:24px; color:${color};`)}>${step.title} ${now}${sub ? `<div style="font-size:14px; line-height:20px; color:${C.muted};">${sub}</div>` : ""}</td>
                </tr>`;
}

/** A step whose state depends on whether the renter's ID check is done. */
type StepPlan = StepState | { verified: StepState; unverified: StepState };

function steps(plan: [StepPlan, StepPlan, StepPlan, StepPlan, StepPlan], requestSub = ""): string {
  const order = [STEP.request, STEP.review, STEP.pay, STEP.id, STEP.pickup];
  const rows = order
    .map((step, i) => {
      const p = plan[i];
      const last = i === order.length - 1;
      const override = i === 0 ? requestSub : undefined;
      if (typeof p === "string") return stepRow(step, p, last, override);
      if (p.verified === p.unverified) return stepRow(step, p.verified, last, override);
      return `{{#ID_VERIFIED}}${stepRow(step, p.verified, last, override)}{{/ID_VERIFIED}}{{^ID_VERIFIED}}${stepRow(step, p.unverified, last, override)}{{/ID_VERIFIED}}`;
    })
    .join("");
  return `
          <tr>
            <td class="px" ${td("padding:24px 32px 4px;")}>
              <div style="font-size:20px; line-height:26px; font-weight:600; color:${C.ink};">Where your booking stands</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px;">${rows}
              </table>
            </td>
          </tr>`;
}

function button(label: string, urlVar: string): string {
  return `
          <tr>
            <td class="px" style="padding:28px 32px 8px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" bgcolor="${C.gold}" style="background-color:${C.gold}; border-radius:999px;">
                    <a href="{{${urlVar}}}" target="_blank" style="display:block; padding:16px 24px; font-family:${FONT}; font-size:17px; line-height:22px; font-weight:600; color:${C.onGold}; text-decoration:none;">${label}</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`;
}

function note(text: string): string {
  return `
          <tr>
            <td class="px" ${td(`padding:14px 32px 0; font-size:15px; line-height:22px; color:${C.body};`)}>${text}</td>
          </tr>`;
}

const footer = `
          <tr>
            <td class="px" ${td("padding:20px 32px 28px;")}>
              <div style="border-top:1px solid ${C.line}; padding-top:18px; font-size:14px; line-height:21px; color:${C.muted};">{{SUPPORT_LINE}}</div>
              <div style="padding-top:10px; font-size:13px; line-height:19px; color:${C.muted};">Drive Exotiq &middot; Booking {{BOOKING_REF}}</div>
            </td>
          </tr>`;

const TWO_CHARGES = "Your card shows two charges: {{OPERATOR_NAME}} for the rental and EXOTIQ RENT for the service fee.";

const ID: StepPlan = { verified: "done", unverified: "next" };

export const templates = {
  // rent-create-booking, the moment a request is made. The renter's durable copy of the private booking link.
  bookingRequest: page(
    "Request sent",
    "Request sent for the {{VEHICLE_NAME}}, {{PICKUP_DAY}} to {{RETURN_DAY}}. Nothing has been charged.",
    [
      brand,
      photo,
      status("Request sent", "{{OPERATOR_NAME}} is reviewing your request. Nothing has been charged yet."),
      tripCard({ money: [{ label: "Total", sub: "Includes all fees", value: "{{GRAND_TOTAL}}", total: true }] }),
      steps(["done", "now", "next", ID, "next"], "Nothing has been charged."),
      button("View your booking", "BOOKING_URL"),
      note("Keep this email. The button is your private link to booking {{BOOKING_REF}}."),
      footer,
    ].join(""),
  ),

  // rent-approve-booking and rent-resend-payment-link: approved, the pay link is open until the deadline.
  paymentApproved: page(
    "Approved. Pay to confirm.",
    "{{OPERATOR_NAME}} approved your {{VEHICLE_NAME}}. Pay by {{PAYMENT_DEADLINE}} to confirm.",
    [
      brand,
      photo,
      status("Approved. Pay to confirm.", "{{OPERATOR_NAME}} approved your request. Pay by {{PAYMENT_DEADLINE}} to confirm your booking."),
      tripCard({
        money: [
          { label: "Rental", value: "{{RENTAL_AMOUNT}}" },
          { label: "Service fee", value: "{{SERVICE_FEE}}" },
          { label: "Total", sub: "Includes all fees", value: "{{GRAND_TOTAL}}", total: true },
        ],
      }),
      note(TWO_CHARGES),
      steps(["done", "done", "now", ID, "next"]),
      button("Pay to confirm", "BOOKING_URL"),
      note("If the payment window closes, the dates go back on the calendar. Nothing is charged until you pay."),
      footer,
    ].join(""),
  ),

  // rent-payment-scheduler, about 24 hours before the payment window closes.
  paymentReminder: page(
    "Your dates are held until {{PAYMENT_DEADLINE}}",
    "Your {{VEHICLE_NAME}} is held until {{PAYMENT_DEADLINE}}. Pay to confirm.",
    [
      brand,
      photo,
      status("Still holding your dates.", "Pay by {{PAYMENT_DEADLINE}} to confirm your {{VEHICLE_NAME}}. After that the dates go back on the calendar."),
      tripCard({ money: [{ label: "Total", sub: "Includes all fees", value: "{{GRAND_TOTAL}}", total: true }] }),
      steps(["done", "done", "now", ID, "next"]),
      button("Pay to confirm", "BOOKING_URL"),
      note("Nothing has been charged yet."),
      footer,
    ].join(""),
  ),

  // rent-payment-webhook, once both charges have cleared.
  receiptConfirmed: page(
    "Your {{VEHICLE_NAME}} is booked.",
    "Paid. Your {{VEHICLE_NAME}} is booked for {{PICKUP_DAY}} to {{RETURN_DAY}}.",
    [
      brand,
      photo,
      status(
        "Your {{VEHICLE_NAME}} is booked.",
        "Payment received.{{^ID_VERIFIED}} One step left: verify your ID.{{/ID_VERIFIED}}{{#ID_VERIFIED}} {{OPERATOR_NAME}} will be in touch before pickup.{{/ID_VERIFIED}}",
      ),
      tripCard({
        extra: `{{#LOCATION}}
                <tr>
                  <td colspan="2" ${td(`border-top:1px solid ${C.line}; padding:14px 22px;`)}>
                    <div style="font-size:14px; line-height:20px; color:${C.muted};">Pickup place</div>
                    <div style="padding-top:4px; font-size:15px; line-height:22px; color:${C.ink};">{{LOCATION}}</div>
                  </td>
                </tr>{{/LOCATION}}`,
        money: [
          { label: "Rental", value: "{{RENTAL_AMOUNT}}" },
          { label: "Service fee", value: "{{SERVICE_FEE}}" },
          { label: "Total paid", sub: "Includes all fees", value: "{{GRAND_TOTAL}}", total: true },
        ],
      }),
      note(TWO_CHARGES),
      steps(["done", "done", "done", { verified: "done", unverified: "now" }, { verified: "now", unverified: "next" }]),
      button("View your booking", "BOOKING_URL"),
      note("Free cancellation with a full refund until 72 hours before pickup."),
      footer,
    ].join(""),
  ),

  // rent-cancel-booking and rent-refund-booking.
  refundConfirmation: page(
    "Refunded in full",
    "Booking {{BOOKING_REF}} is cancelled and both charges are refunded.",
    [
      brand,
      photo,
      status("Refunded in full.", "Booking {{BOOKING_REF}} is cancelled. Both charges are on their way back to your card."),
      tripCard({
        money: [
          { label: "Rental", value: "{{RENTAL_AMOUNT}}" },
          { label: "Service fee", value: "{{SERVICE_FEE}}" },
          { label: "Total refunded", value: "{{GRAND_TOTAL}}", total: true },
        ],
      }),
      note("Refunds usually reach your statement in 5 to 10 business days, depending on your bank."),
      button("Browse the fleet", "STOREFRONT_URL"),
      footer,
    ].join(""),
  ),

  // rent-payment-scheduler, when an approved booking was not paid in time.
  paymentExpired: page(
    "Payment window closed",
    "The payment window for your {{VEHICLE_NAME}} closed and the dates were released. Nothing was charged.",
    [
      brand,
      photo,
      status("Payment window closed.", "Booking {{BOOKING_REF}} was not paid in time, so the dates went back on the calendar. Nothing was charged."),
      tripCard(),
      button("Book it again", "VEHICLE_URL"),
      note("Same car, new dates: send a new request whenever you are ready."),
      footer,
    ].join(""),
  ),

  // rent-payment-scheduler, to the rental company's owners and admins.
  operatorExpired: page(
    "Payment window expired",
    "Booking {{BOOKING_REF}} was not paid in time. The dates are back on your calendar.",
    [
      brand,
      photo,
      status("Payment window expired.", "Booking {{BOOKING_REF}} was not paid in time. The dates are back on your calendar and the renter was told."),
      tripCard(),
      button("Open bookings", "OPERATOR_URL"),
      footer,
    ].join(""),
  ),

  // rent-payment-webhook, after payment when the renter's ID check is not done yet.
  verifyIdRequested: page(
    "Verify your ID",
    "Paid. Verify your ID to finish booking the {{VEHICLE_NAME}}.",
    [
      brand,
      photo,
      status("Verify your ID.", "Your payment for the {{VEHICLE_NAME}} went through. The last step is a quick ID check with our secure partner."),
      tripCard(),
      steps(["done", "done", "done", "now", "next"]),
      button("Verify my ID", "VERIFY_URL"),
      note("Once it clears, {{OPERATOR_NAME}} will be in touch with pickup details."),
      footer,
    ].join(""),
  ),

  // rent-payment-scheduler, a few hours before an unfinished request is cancelled. Sent to the renter and to the
  // rental company; ACTION_NEEDED, ACTION_LABEL and ACTION_URL say what each of them has to do.
  holdWarning: page(
    "Action needed by {{DEADLINE}}",
    "Booking {{BOOKING_REF}} needs {{ACTION_NEEDED}} by {{DEADLINE}}.",
    [
      brand,
      photo,
      status("Action needed.", "Booking {{BOOKING_REF}} needs {{ACTION_NEEDED}}. Without it, the request is cancelled on {{DEADLINE}} and the dates go back on the calendar. Nothing has been charged."),
      tripCard(),
      button("{{ACTION_LABEL}}", "ACTION_URL"),
      footer,
    ].join(""),
  ),

  // rent-payment-scheduler, after an unfinished request was cancelled. Sent to the renter and the rental company.
  holdCancelled: page(
    "Request cancelled",
    "Booking {{BOOKING_REF}} was cancelled: {{REASON_HUMAN}}. Nothing was charged.",
    [
      brand,
      photo,
      status("Request cancelled.", "Booking {{BOOKING_REF}} was cancelled because {{REASON_HUMAN}}. Nothing was charged and the dates went back on the calendar."),
      tripCard(),
      button("{{ACTION_LABEL}}", "ACTION_URL"),
      footer,
    ].join(""),
  ),

  // rent-extend-booking: the written notice of an extension charged to the card on file (required for an
  // off-session charge).
  bookingExtended: page(
    "Trip extended",
    "Booking {{BOOKING_REF}} is extended to {{NEW_RETURN_DAY}}. {{EXTENSION_TOTAL}} was charged to your card on file.",
    [
      brand,
      photo,
      status("Trip extended.", "At your request ({{CHANNEL}}), {{OPERATOR_NAME}} extended your {{VEHICLE_NAME}} by {{ADDED_DAYS_LABEL}}. Your card on file was charged {{EXTENSION_TOTAL}}."),
      tripCard({
        returnLabel: "New return",
        returnDay: "{{NEW_RETURN_DAY}}",
        returnSub: "{{ADDED_DAYS_LABEL}} added",
        money: [
          { label: "Rental", sub: "{{ADDED_DAYS_LABEL}} at {{RATE_PER_DAY}} a day", value: "{{EXTENSION_RENTAL}}" },
          { label: "Service fee", value: "{{EXTENSION_SERVICE_FEE}}" },
          { label: "Total charged", value: "{{EXTENSION_TOTAL}}", total: true },
        ],
      }),
      note(TWO_CHARGES),
      note("If you did not ask for this extension, reply to this email right away. We will reverse the charge and restore your original return date."),
      button("View your booking", "BOOKING_URL"),
      footer,
    ].join(""),
  ),
} as const;

export type TemplateName = keyof typeof templates;
