// The variables every renter email shares, built from one booking, its team and its car.
// Pure: no database or Deno calls, so vitest covers it. renterEmailContext.ts loads the rows.
//
// Two rules this file exists for:
// - The car's name is the name the listing shows (vehicles.name, else year make model), never the word "Vehicle".
// - Money matches the renter site: Rental (operator leg), Service fee (the whole Exotiq leg), Total (both).

import { exotiqLegCents } from "./checkoutDisclosure.ts";
import {
  buildPayUrl,
  buildStorefrontUrl,
  buildVehicleUrl,
  formatCurrency,
  formatDateRange,
  formatPaymentDeadline,
  formatPickupTime,
  shortVehicleName,
} from "./rentFormat.ts";

type Str = string | null | undefined;
type Num = number | string | null | undefined;

export type EmailBooking = {
  booking_ref: string;
  start_date: string;
  end_date: string;
  pickup_location?: Str;
  vehicle_name?: Str;
  total_value?: Num;
  platform_fee_cents?: Num;
  protection_total_cents?: Num;
  state_fee_cents?: Num;
  processing_fee_cents?: Num;
  confirmation_token?: Str;
  payment_due_at?: Str;
  paid_at?: Str;
};

export type EmailVehicle = {
  name?: Str;
  year?: Num;
  make?: Str;
  model?: Str;
  slug?: Str;
  /** The listing's hero photo, resolved the way public_vehicle_by_slug resolves it. */
  hero_photo_url?: Str;
  pickup_city?: Str;
  pickup_state?: Str;
};

export type EmailTeam = {
  slug?: Str;
  name?: Str;
  currency?: Str;
  timezone?: Str;
  support_email?: Str;
  support_phone?: Str;
};

const clean = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());

/** The name the public listing shows for a car: its own name, else "year make model". Empty when nothing is set. */
export function listingVehicleName(vehicle: EmailVehicle | null | undefined): string {
  if (!vehicle) return "";
  const own = clean(vehicle.name);
  if (own) return own;
  return [clean(vehicle.year), clean(vehicle.make), clean(vehicle.model)].filter(Boolean).join(" ");
}

/**
 * The car's name for an email: the name stored on the booking (what the renter saw when booking), else the
 * listing's current name. Old bookings never stored one. The last resort is a phrase that reads naturally in a
 * sentence; it is never the bare word "Vehicle".
 */
export function vehicleNameForEmail(booking: Pick<EmailBooking, "vehicle_name">, vehicle?: EmailVehicle | null): string {
  return clean(booking.vehicle_name) || listingVehicleName(vehicle) || "rental car";
}

/** Rental, service fee and total in cents, the same split the renter site and the quote show. */
export function renterMoneyCents(booking: EmailBooking): { rental: number; serviceFee: number; total: number } {
  const rental = Math.round(Number(booking.total_value ?? 0) * 100);
  const serviceFee = exotiqLegCents(booking);
  return { rental, serviceFee, total: rental + serviceFee };
}

function localYmd(iso: string, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(iso));
}

/** Calendar days between pickup and return in the team's time zone; at least 1. */
export function rentalDays(startIso: string, endIso: string, timeZone = "UTC"): number {
  const a = Date.parse(`${localYmd(startIso, timeZone)}T00:00:00Z`);
  const b = Date.parse(`${localYmd(endIso, timeZone)}T00:00:00Z`);
  return Math.max(1, Math.round((b - a) / 86_400_000));
}

/** "Mon, Dec 14" in the team's time zone. */
export function formatDay(iso: string, timeZone = "UTC"): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone })
    .format(new Date(iso));
}

/** Only absolute https images are safe to put in an email. */
export function emailImageUrl(url: Str): string {
  const u = clean(url);
  return /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : "";
}

export type RenterEmailInput = {
  booking: EmailBooking;
  team: EmailTeam | null | undefined;
  vehicle: EmailVehicle | null | undefined;
  /** The renter's ID check is done (customers.identity_status = 'verified'). */
  idVerified: boolean;
  /** The renter site's origin; links in emails are contracts (/booking/{ref}?t=, /{team}, /{team}/{vehicle}). */
  origin: string;
  /** The Reply-To address already resolved for this team. */
  replyTo: string;
};

/**
 * The variables shared by every renter template. Every key is always present (an empty string when there is
 * nothing to show) so send-renter-email's check for unresolved placeholders keeps catching real omissions.
 */
export function renterEmailVariables(input: RenterEmailInput): Record<string, string> {
  const { booking, vehicle, idVerified, origin, replyTo } = input;
  const team = input.team ?? {};
  const currency = clean(team.currency) || "USD";
  const timeZone = clean(team.timezone) || "UTC";
  const operatorName = clean(team.name) || "The rental company";
  const vehicleName = vehicleNameForEmail(booking, vehicle);
  const money = renterMoneyCents(booking);
  const days = rentalDays(booking.start_date, booking.end_date, timeZone);
  const teamSlug = clean(team.slug);
  const storefrontUrl = teamSlug ? buildStorefrontUrl(teamSlug, origin) : origin;
  const vehicleSlug = clean(vehicle?.slug);
  const city = [clean(vehicle?.pickup_city), clean(vehicle?.pickup_state)].filter(Boolean).join(", ");
  const token = clean(booking.confirmation_token);
  // Operator contact details are shared after payment only; before that the renter replies to this email.
  const phone = clean(booking.paid_at) ? clean(team.support_phone) : "";
  const supportLine = phone
    ? `Questions? Reply to this email, write ${replyTo}, or call ${phone}.`
    : `Questions? Reply to this email or write ${replyTo}.`;

  return {
    BOOKING_REF: booking.booking_ref,
    OPERATOR_NAME: operatorName,
    VEHICLE_NAME: vehicleName,
    VEHICLE_SHORT: shortVehicleName(vehicleName),
    VEHICLE_PHOTO_URL: emailImageUrl(vehicle?.hero_photo_url),
    PICKUP_CITY: city,
    PICKUP_DAY: formatDay(booking.start_date, timeZone),
    PICKUP_TIME: formatPickupTime(booking.start_date, timeZone),
    RETURN_DAY: formatDay(booking.end_date, timeZone),
    RETURN_TIME: formatPickupTime(booking.end_date, timeZone),
    DAYS_LABEL: days === 1 ? "1 day" : `${days} days`,
    DATE_RANGE: formatDateRange(booking.start_date, booking.end_date),
    LOCATION: clean(booking.pickup_location),
    RENTAL_AMOUNT: formatCurrency(money.rental / 100, currency),
    SERVICE_FEE: formatCurrency(money.serviceFee / 100, currency),
    GRAND_TOTAL: formatCurrency(money.total / 100, currency),
    PAYMENT_DEADLINE: booking.payment_due_at ? formatPaymentDeadline(booking.payment_due_at, timeZone) : "",
    ID_VERIFIED: idVerified ? "yes" : "",
    BOOKING_URL: token ? buildPayUrl(booking.booking_ref, token, origin) : storefrontUrl,
    STOREFRONT_URL: storefrontUrl,
    VEHICLE_URL: teamSlug && vehicleSlug ? buildVehicleUrl(teamSlug, vehicleSlug, origin) : storefrontUrl,
    SUPPORT_LINE: supportLine,
  };
}

/** Subject lines, kept here so every sender names the car the same way. */
export function renterSubject(kind: string, v: Record<string, string>): string {
  const car = v.VEHICLE_NAME;
  const ref = v.BOOKING_REF;
  switch (kind) {
    case "bookingRequest": return `Request sent: ${car} · ${ref}`;
    case "paymentApproved": return `Approved. Pay to confirm your ${car} · ${ref}`;
    case "paymentLinkResend": return `Your payment link for the ${car} · ${ref}`;
    case "paymentReminder": return `24 hours left to pay for your ${car} · ${ref}`;
    case "receiptConfirmed": return `Your ${car} is booked · ${ref}`;
    case "verifyIdRequested": return `Verify your ID for your ${car} · ${ref}`;
    case "refundConfirmation": return `Refunded: ${car} · ${ref}`;
    case "paymentExpired": return `Payment window closed: ${car} · ${ref}`;
    case "holdWarningRenter": return `Action needed: verify your ID for the ${car} · ${ref}`;
    case "holdCancelledRenter": return `Request cancelled, nothing charged: ${car} · ${ref}`;
    case "bookingExtended": return `Trip extended: ${car} · ${ref}`;
    default: return `${car} · ${ref}`;
  }
}
